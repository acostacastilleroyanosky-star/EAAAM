import type { PeriodoModuloId } from './periodos';

export const BACKUP_SCHEMA_VERSION = '1.0' as const;
export const BACKUP_APP_NAME = 'EAAAM' as const;
export const MAX_BACKUP_DOCS_PER_COLLECTION = 10000;

export type BackupGroupId =
  | 'generales'
  | 'control_combustible'
  | 'electricidad'
  | 'distribuciones'
  | 'grupo_electrogeno'
  | 'operaciones'
  | 'gobierno'
  | 'auditoria';

export interface BackupGroupDefinition {
  id: BackupGroupId;
  label: string;
  description: string;
  defaultSelected: boolean;
  exportOnly?: boolean;
}

export const BACKUP_GROUPS: BackupGroupDefinition[] = [
  {
    id: 'generales',
    label: 'Catálogos Generales',
    description: 'Combustibles, historial de precios, vehículos, choferes, tarjetas, cuentas FINCIMEX, servicios eléctricos, áreas, actividades y relaciones.',
    defaultSelected: true,
  },
  {
    id: 'control_combustible',
    label: 'Combustible y Lubricantes',
    description: 'Movimientos de tarjetas, FINCIMEX, Modelo 5073-09 y saldos/movimientos/conciliaciones de lubricantes.',
    defaultSelected: true,
  },
  {
    id: 'electricidad',
    label: 'Electricidad',
    description: 'Autolecturas diarias, planes mensuales y asignaciones de plan por servicio.',
    defaultSelected: true,
  },
  {
    id: 'distribuciones',
    label: 'Distribuciones',
    description: 'Planes, asignaciones, boletas, distribuciones diarias, detalles, otros abastecimientos y configuración.',
    defaultSelected: true,
  },
  {
    id: 'grupo_electrogeno',
    label: 'Grupo Electrógeno',
    description: 'Generadores, tipos de operación, operaciones ANEXO 1 y registros UNE mensuales.',
    defaultSelected: true,
  },
  {
    id: 'operaciones',
    label: 'Operaciones (Bombeo)',
    description: 'Registros diarios de horas bombeadas en estaciones de bombeo y rebombeo.',
    defaultSelected: true,
  },
  {
    id: 'gobierno',
    label: 'Roles, política pública y períodos',
    description: 'roles_sistema y config_sistema/registro_publico (restaurables). periodos_cerrados se incluye solo como referencia (no se sobrescribe ni borra).',
    defaultSelected: true,
  },
  {
    id: 'auditoria',
    label: 'Bitácora de auditoría (solo archivo)',
    description: 'Copia de auditoria_eventos únicamente para archivo histórico; es inmutable y nunca se restaura.',
    defaultSelected: false,
    exportOnly: true,
  },
];

export type BackupPeriodSource = 'fecha' | 'yearMonth' | 'none';

export interface BackupCollectionSpec {
  name: string;
  group: BackupGroupId;
  label: string;
  /** true si puede escribirse en Firestore durante una restauración */
  restorable: boolean;
  /** Para colecciones que no permiten `list` (ej. config_sistema), lista de IDs puntuales */
  singleDocIds?: readonly string[];
  /** Si aplica candado de período contable cerrado */
  periodModule?: PeriodoModuloId;
  periodSource?: BackupPeriodSource;
  /** Nota informativa para el panel de respaldo */
  note?: string;
}

/**
 * Ordenado respetando dependencias padre -> hijo para restauración segura.
 * Excluye explícitamente: perfiles_usuario, presencia_usuarios y config_sistema/bootstrap.
 */
export const BACKUP_COLLECTIONS: readonly BackupCollectionSpec[] = [
  // 1. Gobierno base (antes de catálogos u operaciones)
  {
    name: 'roles_sistema',
    group: 'gobierno',
    label: 'Roles del sistema',
    restorable: true,
  },
  {
    name: 'config_sistema',
    group: 'gobierno',
    label: 'Política pública de acceso',
    restorable: true,
    singleDocIds: ['registro_publico'],
    note: 'Solo respalda y restaura el documento registro_publico (nunca bootstrap).',
  },
  {
    name: 'periodos_cerrados',
    group: 'gobierno',
    label: 'Períodos contables cerrados',
    restorable: false,
    note: 'Solo referencia de respaldo; no se sobrescribe al restaurar para proteger cierres vigentes.',
  },

  // 2. Catálogos generales
  { name: 'combustibles', group: 'generales', label: 'Combustibles', restorable: true },
  {
    name: 'historial_precios_combustible',
    group: 'generales',
    label: 'Historial de precios de combustible',
    restorable: true,
  },
  { name: 'areas', group: 'generales', label: 'Áreas', restorable: true },
  { name: 'actividades', group: 'generales', label: 'Actividades', restorable: true },
  { name: 'tipos_vehiculo', group: 'generales', label: 'Tipos de vehículo', restorable: true },
  { name: 'choferes', group: 'generales', label: 'Choferes', restorable: true },
  { name: 'vehiculos', group: 'generales', label: 'Vehículos', restorable: true },
  {
    name: 'tarjetas_combustible',
    group: 'generales',
    label: 'Tarjetas de combustible',
    restorable: true,
  },
  { name: 'cuentas_fincimex', group: 'generales', label: 'Cuentas FINCIMEX', restorable: true },
  {
    name: 'servicios_electricos',
    group: 'generales',
    label: 'Servicios eléctricos',
    restorable: true,
  },
  {
    name: 'historial_chofer_vehiculo',
    group: 'generales',
    label: 'Historial chofer-vehículo',
    restorable: true,
  },

  // 3. Control de combustible y lubricantes
  {
    name: 'movimientos_combustible',
    group: 'control_combustible',
    label: 'Movimientos de combustible',
    restorable: true,
    periodModule: 'control_combustible',
    periodSource: 'fecha',
  },
  {
    name: 'movimientos_fincimex',
    group: 'control_combustible',
    label: 'Movimientos FINCIMEX',
    restorable: true,
    periodModule: 'control_combustible',
    periodSource: 'fecha',
  },
  {
    name: 'modelo_5073_config_versiones',
    group: 'control_combustible',
    label: 'Configuración Modelo 5073-09',
    restorable: true,
  },
  {
    name: 'modelo_5073_entregas',
    group: 'control_combustible',
    label: 'Entregas y cierres Modelo 5073-09',
    restorable: true,
    periodModule: 'control_combustible',
    periodSource: 'yearMonth',
  },
  {
    name: 'modelo_5073_acumulado_anterior',
    group: 'control_combustible',
    label: 'Acumulado anterior Modelo 5073-09',
    restorable: true,
  },
  {
    name: 'lubricantes_saldos_iniciales',
    group: 'control_combustible',
    label: 'Saldos iniciales de lubricantes',
    restorable: true,
    periodModule: 'control_combustible',
    periodSource: 'yearMonth',
  },
  {
    name: 'lubricantes_movimientos',
    group: 'control_combustible',
    label: 'Movimientos de lubricantes',
    restorable: true,
    periodModule: 'control_combustible',
    periodSource: 'fecha',
  },
  {
    name: 'lubricantes_conciliaciones',
    group: 'control_combustible',
    label: 'Conciliaciones de lubricantes',
    restorable: true,
    periodModule: 'control_combustible',
    periodSource: 'yearMonth',
  },

  // 4. Electricidad (padre -> hijo)
  {
    name: 'autolecturas_electricas',
    group: 'electricidad',
    label: 'Autolecturas eléctricas',
    restorable: true,
    periodModule: 'electricidad',
    periodSource: 'fecha',
  },
  {
    name: 'electricidad_planes_mensuales',
    group: 'electricidad',
    label: 'Planes eléctricos mensuales',
    restorable: true,
    periodModule: 'electricidad',
    periodSource: 'yearMonth',
  },
  {
    name: 'electricidad_planes_servicios',
    group: 'electricidad',
    label: 'Planes eléctricos por servicio',
    restorable: true,
    periodModule: 'electricidad',
    periodSource: 'yearMonth',
  },

  // 5. Distribuciones (padre -> hijo)
  {
    name: 'distribuciones_configuracion',
    group: 'distribuciones',
    label: 'Configuración de distribuciones',
    restorable: true,
  },
  {
    name: 'distribuciones_planes',
    group: 'distribuciones',
    label: 'Planes de distribución',
    restorable: true,
    periodModule: 'distribuciones',
    periodSource: 'yearMonth',
  },
  {
    name: 'distribuciones_asignaciones',
    group: 'distribuciones',
    label: 'Asignaciones de distribución',
    restorable: true,
    periodModule: 'distribuciones',
    periodSource: 'yearMonth',
  },
  {
    name: 'distribuciones_boletas_asignacion',
    group: 'distribuciones',
    label: 'Boletas de asignación',
    restorable: true,
    periodModule: 'distribuciones',
    periodSource: 'fecha',
  },
  {
    name: 'distribuciones_diarias',
    group: 'distribuciones',
    label: 'Distribuciones diarias (cabeceras)',
    restorable: true,
    periodModule: 'distribuciones',
    periodSource: 'fecha',
  },
  {
    name: 'distribuciones_detalles',
    group: 'distribuciones',
    label: 'Distribuciones diarias (detalles)',
    restorable: true,
    periodModule: 'distribuciones',
    periodSource: 'fecha',
  },
  {
    name: 'otros_abastecimientos',
    group: 'distribuciones',
    label: 'Otros abastecimientos',
    restorable: true,
    periodModule: 'distribuciones',
    periodSource: 'fecha',
  },

  // 6. Grupo Electrógeno (padre -> hijo)
  {
    name: 'gee_generadores',
    group: 'grupo_electrogeno',
    label: 'Grupos electrógenos',
    restorable: true,
  },
  {
    name: 'gee_tipos_operacion',
    group: 'grupo_electrogeno',
    label: 'Tipos de operación GEE',
    restorable: true,
  },
  {
    name: 'gee_operaciones',
    group: 'grupo_electrogeno',
    label: 'Operaciones GEE (ANEXO 1)',
    restorable: true,
    periodModule: 'grupo_electrogeno',
    periodSource: 'fecha',
  },
  {
    name: 'gee_une_mensual',
    group: 'grupo_electrogeno',
    label: 'Registros UNE mensuales',
    restorable: true,
    periodModule: 'grupo_electrogeno',
    periodSource: 'yearMonth',
  },

  // 6b. Operaciones (Bombeo diario)
  {
    name: 'operaciones_bombeo_diario',
    group: 'operaciones',
    label: 'Operaciones diarias de bombeo',
    restorable: true,
    periodModule: 'operaciones',
    periodSource: 'fecha',
  },
  {
    name: 'operaciones_estaciones_config',
    group: 'operaciones',
    label: 'Configuración técnica de bombas (potencia y eficiencia)',
    restorable: true,
  },

  // 7. Auditoría (solo archivo histórico)
  {
    name: 'auditoria_eventos',
    group: 'auditoria',
    label: 'Bitácora de auditoría',
    restorable: false,
    note: 'Colección inmutable; solo se exporta para archivo histórico.',
  },
];

export const BACKUP_PROTECTED_EXCLUDED_LABELS: readonly string[] = [
  'perfiles_usuario (evita revocar o alterar accesos del administrador activo)',
  'presencia_usuarios (estado temporal de usuarios en línea)',
  'config_sistema/bootstrap (centinela inmutable de primer administrador)',
  'periodos_cerrados (protegido contra sobrescritura al restaurar)',
  'auditoria_eventos (bitácora inmutable de solo adición)',
];

export interface BackupDocumentEntry {
  id: string;
  data: Record<string, unknown>;
}

export interface BackupManifest {
  format: 'eaaam_firestore_backup';
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  appName: typeof BACKUP_APP_NAME;
  projectId: string;
  firestoreDatabaseId: string;
  createdAt: string;
  createdBy: string;
  selectedGroups: BackupGroupId[];
  collectionCounts: Record<string, number>;
  totalDocuments: number;
  truncatedCollections: string[];
  hashAlgorithm: 'SHA-256';
  sha256: string;
}

export interface BackupBundle {
  manifest: BackupManifest;
  collections: Record<string, BackupDocumentEntry[]>;
}

export interface BackupVerificationResult {
  valid: boolean;
  hashMatched: boolean;
  expectedHash: string | null;
  computedHash: string | null;
  errors: string[];
  warnings: string[];
  bundle: BackupBundle | null;
  totalDocuments: number;
  collectionCount: number;
}

export type RestoreMode = 'missing_only' | 'merge_overwrite';

export interface RestoreCollectionPlan {
  name: string;
  label: string;
  group: BackupGroupId;
  restorable: boolean;
  totalInBackup: number;
  blockedByClosedPeriod: number;
  blockedPeriods: string[];
  eligibleCount: number;
  skipReason?: string;
}

export interface RestorePreflightReport {
  canExecute: boolean;
  mode: RestoreMode;
  totalInSelection: number;
  totalEligible: number;
  totalBlockedByClosedPeriod: number;
  totalProtectedSkipped: number;
  blockedPeriodIds: string[];
  collectionPlans: RestoreCollectionPlan[];
  warnings: string[];
}

export interface BackupProgressEvent {
  phase: 'export' | 'restore';
  current: number;
  total: number;
  collectionName: string;
  collectionLabel: string;
  processedDocs: number;
}

export interface RestoreExecutionResult {
  writtenCount: number;
  skippedClosedPeriodCount: number;
  skippedExistingCount: number;
  skippedProtectedCount: number;
  failedCollections: Array<{ collection: string; error: string }>;
  durationMs: number;
}
