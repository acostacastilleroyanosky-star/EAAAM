import { supabase } from './supabaseClient';
import type {
  ModuleAccessLevel,
  ModulePermissionsMap,
  RoleBaseLevel,
  RoleDefinitionRecord,
  UserAccountStatus,
  UserProfileRecord,
} from '../types/auth';
import type { ModuleId } from '../types/navigation';

interface RoleRow {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  nivel_base: string;
  permisos_por_defecto: Record<string, unknown> | null;
  es_sistema: boolean;
  creado_en: string;
  actualizado_en: string;
}

interface PerfilRow {
  id: string;
  email: string;
  nombre_completo: string | null;
  rol: string;
  estado: string;
  permisos_modulos: Record<string, unknown> | null;
  observaciones: string | null;
  autorizado_por: string | null;
  autorizado_en: string | null;
  creado_en: string;
  actualizado_en: string;
}

function normalizePermissionsMap(raw: unknown): ModulePermissionsMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: ModulePermissionsMap = {};
  Object.entries(raw as Record<string, unknown>).forEach(([key, val]) => {
    if (val === 'ninguno' || val === 'lectura' || val === 'escritura') {
      result[key as ModuleId] = val as ModuleAccessLevel;
    }
  });
  return result;
}

function mapRoleRow(row: RoleRow): RoleDefinitionRecord {
  return {
    codigo: row.codigo,
    nombre: row.nombre,
    descripcion: row.descripcion ?? '',
    nivelBase: (row.nivel_base as RoleBaseLevel) || 'pendiente',
    permisosPorDefecto: normalizePermissionsMap(row.permisos_por_defecto),
    esSistema: Boolean(row.es_sistema),
    creadoEn: row.creado_en,
    actualizadoEn: row.actualizado_en,
  };
}

function mapPerfilRow(row: PerfilRow): UserProfileRecord {
  return {
    id: row.id,
    email: row.email ?? '',
    nombreCompleto: row.nombre_completo ?? '',
    rol: row.rol || 'pendiente',
    estado: (row.estado as UserAccountStatus) || 'pendiente',
    permisosModulos: normalizePermissionsMap(row.permisos_modulos),
    observaciones: row.observaciones ?? '',
    autorizadoPor: row.autorizado_por ?? null,
    autorizadoEn: row.autorizado_en ?? null,
    creadoEn: row.creado_en,
    actualizadoEn: row.actualizado_en,
  };
}

export function isSecuritySchemaMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string };
  const code = String(e.code ?? '');
  const msg = String(e.message ?? '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42883' ||
    (msg.includes('perfiles_usuario') &&
      (msg.includes('does not exist') || msg.includes('schema cache'))) ||
    (msg.includes('roles_sistema') &&
      (msg.includes('does not exist') || msg.includes('schema cache'))) ||
    (msg.includes('asegurar_perfil_usuario') &&
      (msg.includes('does not exist') ||
        msg.includes('schema cache') ||
        msg.includes('could not find')))
  );
}

function requireClient() {
  if (!supabase) {
    throw new Error('El cliente de Supabase no está configurado.');
  }
  return supabase;
}

export async function fetchAllRoles(): Promise<RoleDefinitionRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('roles_sistema')
    .select('*')
    .order('es_sistema', { ascending: false })
    .order('nombre', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => mapRoleRow(r as RoleRow));
}

export async function ensureCurrentUserProfile(): Promise<{
  profile: UserProfileRecord;
  roles: RoleDefinitionRecord[];
}> {
  const client = requireClient();
  const [{ data: profileData, error: profileError }, roles] = await Promise.all([
    client.rpc('asegurar_perfil_usuario'),
    fetchAllRoles(),
  ]);

  if (profileError) throw profileError;
  if (!profileData) {
    throw new Error('No se pudo obtener el perfil de autorización del usuario.');
  }

  return {
    profile: mapPerfilRow(profileData as PerfilRow),
    roles,
  };
}

export async function fetchAllUserProfiles(): Promise<UserProfileRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('perfiles_usuario')
    .select('*')
    .order('creado_en', { ascending: true });

  if (error) throw error;
  return (data ?? []).map((r) => mapPerfilRow(r as PerfilRow));
}

export async function adminUpdateUserProfile(params: {
  userId: string;
  rol: string;
  estado: UserAccountStatus;
  permisosModulos: ModulePermissionsMap;
  observaciones?: string;
}): Promise<UserProfileRecord> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_actualizar_perfil', {
    p_user_id: params.userId,
    p_rol: params.rol,
    p_estado: params.estado,
    p_permisos_modulos: params.permisosModulos,
    p_observaciones: params.observaciones ?? null,
  });
  if (error) throw error;
  return mapPerfilRow(data as PerfilRow);
}

export async function adminSaveRole(params: {
  codigo: string;
  nombre: string;
  descripcion: string;
  nivelBase: Exclude<RoleBaseLevel, 'pendiente'>;
  permisosPorDefecto: ModulePermissionsMap;
}): Promise<RoleDefinitionRecord> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_guardar_rol', {
    p_codigo: params.codigo,
    p_nombre: params.nombre,
    p_descripcion: params.descripcion,
    p_nivel_base: params.nivelBase,
    p_permisos_por_defecto: params.permisosPorDefecto,
  });
  if (error) throw error;
  return mapRoleRow(data as RoleRow);
}

export async function adminDeleteRole(codigo: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('admin_eliminar_rol', {
    p_codigo: codigo,
  });
  if (error) throw error;
}

export async function adminDeleteUserProfile(userId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('perfiles_usuario').delete().eq('id', userId);
  if (error) throw error;
}
