export type ModuleId =
  | 'dashboard'
  | 'generales'
  | 'control_combustible'
  | 'distribuciones'
  | 'electricidad'
  | 'grupo_electrogeno'
  | 'operaciones'
  | 'agua'
  | 'transporte'
  | 'reportes'
  | 'usuarios';

export type SubmoduleId =
  | 'tarjetas'
  | 'fincimex'
  | 'vehiculos'
  | 'choferes'
  | 'servicios_electricos'
  | 'combustible'
  | 'actividades'
  | 'areas'
  | 'movimientos'
  | 'submayor_tarjeta'
  | 'resumen_tarjetas'
  | 'submayor_cuenta'
  | 'modelo_5073'
  | 'lubricantes'
  | 'dist_panel'
  | 'dist_planes'
  | 'dist_asignaciones'
  | 'dist_diaria'
  | 'dist_control'
  | 'dist_resumen'
  | 'dist_reportes'
  | 'dashboard_electrico'
  | 'autolecturas'
  | 'bitacora_electrica'
  | 'planes_electricos'
  | 'historial_lecturas'
  | 'reportes_electricos'
  | 'gee_panel'
  | 'gee_datos'
  | 'gee_operaciones'
  | 'gee_acumulativo'
  | 'gee_reporte'
  | 'operaciones'
  | 'operaciones_registro'
  | 'operaciones_resumen'
  | 'agua_control'
  | 'viajes'
  | 'recorridos_resumen'
  | 'exportaciones'
  | 'alertas'
  | 'gestion_usuarios';

export type FeatureStage = 'estructura_visual' | 'pendiente_bd' | 'pendiente_definicion';

export interface SubmoduleDefinition {
  id: SubmoduleId;
  label: string;
  description: string;
  stage: FeatureStage;
}

export interface ModuleDefinition {
  id: ModuleId;
  label: string;
  shortDescription: string;
  stage: FeatureStage;
  submodules: SubmoduleDefinition[];
}

export interface AppRoute {
  moduleId: ModuleId;
  submoduleId: SubmoduleId | null;
}

export interface UserSessionInfo {
  email: string;
  displayName: string;
  roleLabel: string;
  authMode: 'acceso_directo' | 'preview_visual' | 'firebase_auth';
}
