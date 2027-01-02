import type { ModuleId } from './navigation';

export type RoleBaseLevel = 'pendiente' | 'administrador' | 'operador' | 'consultor';

export type ModuleAccessLevel = 'ninguno' | 'lectura' | 'escritura';

export type ModulePermissionsMap = Partial<Record<ModuleId, ModuleAccessLevel>>;

export type UserAccountStatus = 'pendiente' | 'activo' | 'bloqueado';

export interface AuthPublicSettings {
  allowSelfRegistration: boolean;
  requireAdminApproval: boolean;
  sessionTimeoutMinutes: number;
  supportContact: string;
  updatedAt: string;
}

export const DEFAULT_AUTH_PUBLIC_SETTINGS: AuthPublicSettings = {
  allowSelfRegistration: false,
  requireAdminApproval: true,
  sessionTimeoutMinutes: 60,
  supportContact: 'Soporte TI · EAAAM Aguas Mariel',
  updatedAt: '',
};

export const MIN_PASSWORD_LENGTH = 8;

export function evaluatePasswordStrength(password: string): {
  valid: boolean;
  score: number;
  label: string;
  checks: {
    length: boolean;
    upper: boolean;
    lower: boolean;
    number: boolean;
  };
} {
  const checks = {
    length: password.length >= MIN_PASSWORD_LENGTH,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password),
  };
  const score = [checks.length, checks.upper, checks.lower, checks.number].filter(Boolean).length;
  const label =
    score <= 1 ? 'Débil' : score === 2 ? 'Básica' : score === 3 ? 'Buena' : 'Fuerte';
  return {
    valid: checks.length && (checks.upper || checks.lower) && checks.number,
    score,
    label,
    checks,
  };
}

export interface RoleDefinitionRecord {
  codigo: string;
  nombre: string;
  descripcion: string;
  nivelBase: RoleBaseLevel;
  permisosPorDefecto: ModulePermissionsMap;
  esSistema: boolean;
  creadoEn: string;
  actualizadoEn: string;
}

export interface UserProfileRecord {
  id: string;
  email: string;
  username?: string | null;
  authMethod?: 'google' | 'password';
  nombreCompleto: string;
  rol: string;
  estado: UserAccountStatus;
  permisosModulos: ModulePermissionsMap;
  observaciones: string;
  autorizadoPor: string | null;
  autorizadoEn: string | null;
  debeCambiarPassword?: boolean;
  creadoEn: string;
  actualizadoEn: string;
}

export interface ConfigurableModuleMeta {
  id: ModuleId;
  label: string;
  supportsWrite: boolean;
  note?: string;
}

export const CONFIGURABLE_MODULES: ConfigurableModuleMeta[] = [
  { id: 'dashboard', label: 'Dashboard General', supportsWrite: false, note: 'Vista principal' },
  { id: 'generales', label: 'Generales (Catálogos)', supportsWrite: true },
  { id: 'control_combustible', label: 'Combustible y Lubricantes', supportsWrite: true },
  { id: 'distribuciones', label: 'Distribuciones', supportsWrite: true },
  { id: 'electricidad', label: 'Electricidad', supportsWrite: true },
  { id: 'grupo_electrogeno', label: 'Grupo Electrógeno', supportsWrite: true },
  { id: 'operaciones', label: 'Agua · Operaciones (Bombeo)', supportsWrite: true },
  { id: 'agua', label: 'Agua', supportsWrite: false, note: 'Agrupa Operaciones y futuros submódulos de acueducto' },
  { id: 'transporte', label: 'Transporte', supportsWrite: false, note: 'En definición funcional (sin colecciones activas)' },
  { id: 'reportes', label: 'Reportes', supportsWrite: false, note: 'Consultas y exportación' },
];

export const ACCOUNT_STATUS_LABELS: Record<UserAccountStatus, string> = {
  pendiente: 'En espera',
  activo: 'Autorizado',
  bloqueado: 'Bloqueado',
};

export const BASE_LEVEL_LABELS: Record<RoleBaseLevel, string> = {
  pendiente: 'Sin acceso (en espera)',
  administrador: 'Administrador (acceso total)',
  operador: 'Operador (lectura/escritura por módulo)',
  consultor: 'Consultor (solo lectura)',
};

export const DEFAULT_ROLE_FALLBACKS: Record<string, RoleDefinitionRecord> = {
  pendiente: {
    codigo: 'pendiente',
    nombre: 'Pendiente de autorización',
    descripcion: 'Cuenta en espera de revisión. Sin acceso a módulos ni datos.',
    nivelBase: 'pendiente',
    permisosPorDefecto: {},
    esSistema: true,
    creadoEn: '',
    actualizadoEn: '',
  },
  administrador: {
    codigo: 'administrador',
    nombre: 'Administrador',
    descripcion: 'Acceso total a todos los módulos y gestión de usuarios y roles.',
    nivelBase: 'administrador',
    permisosPorDefecto: {
      dashboard: 'lectura',
      generales: 'escritura',
      control_combustible: 'escritura',
      distribuciones: 'escritura',
      electricidad: 'escritura',
      grupo_electrogeno: 'escritura',
      operaciones: 'escritura',
      agua: 'lectura',
      transporte: 'lectura',
      reportes: 'lectura',
      usuarios: 'escritura',
    },
    esSistema: true,
    creadoEn: '',
    actualizadoEn: '',
  },
  consultor: {
    codigo: 'consultor',
    nombre: 'Consultor',
    descripcion: 'Solo lectura en los módulos autorizados para el usuario.',
    nivelBase: 'consultor',
    permisosPorDefecto: {
      dashboard: 'lectura',
      generales: 'lectura',
      control_combustible: 'lectura',
      distribuciones: 'lectura',
      electricidad: 'lectura',
      grupo_electrogeno: 'lectura',
      operaciones: 'lectura',
      agua: 'lectura',
      reportes: 'lectura',
    },
    esSistema: true,
    creadoEn: '',
    actualizadoEn: '',
  },
  operador: {
    codigo: 'operador',
    nombre: 'Operador',
    descripcion: 'Registra datos y operaciones en los módulos autorizados con escritura.',
    nivelBase: 'operador',
    permisosPorDefecto: {
      dashboard: 'lectura',
      generales: 'lectura',
      control_combustible: 'escritura',
      distribuciones: 'escritura',
      electricidad: 'escritura',
      grupo_electrogeno: 'escritura',
      operaciones: 'escritura',
      agua: 'lectura',
      reportes: 'lectura',
    },
    esSistema: true,
    creadoEn: '',
    actualizadoEn: '',
  },
};

export function findRoleDefinition(
  rolCodigo: string,
  roles: RoleDefinitionRecord[]
): RoleDefinitionRecord {
  return (
    roles.find((r) => r.codigo === rolCodigo) ??
    DEFAULT_ROLE_FALLBACKS[rolCodigo] ??
    DEFAULT_ROLE_FALLBACKS.pendiente
  );
}

export function getRoleBadgeClass(nivelBase: RoleBaseLevel): string {
  switch (nivelBase) {
    case 'administrador':
      return 'border-indigo-300 bg-indigo-50 text-indigo-800';
    case 'operador':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    case 'consultor':
      return 'border-blue-300 bg-blue-50 text-blue-800';
    default:
      return 'border-amber-300 bg-amber-50 text-amber-800';
  }
}

export function isUserAuthorized(
  profile: UserProfileRecord | null,
  roles: RoleDefinitionRecord[]
): boolean {
  if (!profile || profile.estado !== 'activo') return false;
  const roleDef = findRoleDefinition(profile.rol, roles);
  return roleDef.nivelBase !== 'pendiente';
}

export function isProfileAdmin(
  profile: UserProfileRecord | null,
  roles: RoleDefinitionRecord[]
): boolean {
  if (!profile || profile.estado !== 'activo') return false;
  const roleDef = findRoleDefinition(profile.rol, roles);
  return roleDef.nivelBase === 'administrador';
}

export function getEffectiveModuleAccess(
  profile: UserProfileRecord | null,
  roles: RoleDefinitionRecord[],
  moduleId: ModuleId
): ModuleAccessLevel {
  if (!profile || profile.estado !== 'activo') return 'ninguno';
  const roleDef = findRoleDefinition(profile.rol, roles);

  if (roleDef.nivelBase === 'pendiente') return 'ninguno';
  if (roleDef.nivelBase === 'administrador') return 'escritura';
  if (moduleId === 'usuarios') return 'ninguno';

  const rawLevel =
    profile.permisosModulos[moduleId] ??
    roleDef.permisosPorDefecto[moduleId] ??
    'ninguno';

  if (roleDef.nivelBase === 'consultor') {
    return rawLevel === 'lectura' || rawLevel === 'escritura' ? 'lectura' : 'ninguno';
  }

  return rawLevel;
}

export function canAccessModule(
  profile: UserProfileRecord | null,
  roles: RoleDefinitionRecord[],
  moduleId: ModuleId
): boolean {
  return getEffectiveModuleAccess(profile, roles, moduleId) !== 'ninguno';
}

export function canWriteModule(
  profile: UserProfileRecord | null,
  roles: RoleDefinitionRecord[],
  moduleId: ModuleId
): boolean {
  return getEffectiveModuleAccess(profile, roles, moduleId) === 'escritura';
}

export function getAllowedModules(
  profile: UserProfileRecord | null,
  roles: RoleDefinitionRecord[]
): ModuleId[] {
  if (!isUserAuthorized(profile, roles)) return [];
  const allIds: ModuleId[] = [
    'dashboard',
    'generales',
    'control_combustible',
    'distribuciones',
    'electricidad',
    'grupo_electrogeno',
    'operaciones',
    'agua',
    'transporte',
    'reportes',
    'usuarios',
  ];
  const allowed = allIds.filter((id) => canAccessModule(profile, roles, id));
  if (allowed.includes('operaciones') && !allowed.includes('agua')) {
    const opsIdx = allowed.indexOf('operaciones');
    allowed.splice(opsIdx + 1, 0, 'agua');
  }
  return allowed;
}
