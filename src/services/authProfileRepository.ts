import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_AUTH_PUBLIC_SETTINGS,
  DEFAULT_ROLE_FALLBACKS,
  MIN_PASSWORD_LENGTH,
  isProfileAdmin,
  type AuthPublicSettings,
  type ModuleAccessLevel,
  type ModulePermissionsMap,
  type RoleBaseLevel,
  type RoleDefinitionRecord,
  type UserAccountStatus,
  type UserProfileRecord,
} from '../types/auth';
import type { ModuleId } from '../types/navigation';
import { clientMemoryCache } from '../utils/memoryCache';
import {
  OperationType,
  auth,
  clampOptStr,
  clampStr,
  db,
  getSecondaryProvisionerAuth,
  handleFirestoreError,
  sanitizeDocId,
} from './firebaseClient';

const INTERNAL_USERNAME_DOMAIN = 'usuarios.eaaam.local';
const ROLES_COLLECTION = 'roles_sistema';
const PROFILES_COLLECTION = 'perfiles_usuario';
const PRESENCE_COLLECTION = 'presencia_usuarios';
const CONFIG_COLLECTION = 'config_sistema';
const AUTH_PUBLIC_DOC_ID = 'registro_publico';
const ROLES_CACHE_KEY = 'system_roles_list';
const AUTH_SETTINGS_CACHE_KEY = 'auth_public_settings';
const NON_SENSITIVE_CACHE_TTL_MS = 60_000;

export function resolveLoginIdentifierToEmail(identifier: string): {
  authEmail: string;
  username: string | null;
} {
  const trimmed = identifier.trim().toLowerCase();
  if (!trimmed) {
    throw new Error('Ingresa un nombre de usuario o correo electrónico.');
  }
  if (trimmed.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      throw new Error('El formato del correo electrónico no es válido.');
    }
    return { authEmail: trimmed, username: null };
  }
  if (!/^[a-z0-9._-]{3,50}$/.test(trimmed)) {
    throw new Error(
      'El nombre de usuario debe tener entre 3 y 50 caracteres (solo letras, números, punto, guion o guion bajo, sin espacios).'
    );
  }
  return {
    authEmail: `${trimmed}@${INTERNAL_USERNAME_DOMAIN}`,
    username: trimmed,
  };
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

function mapRoleDoc(codigo: string, raw: Record<string, unknown>): RoleDefinitionRecord {
  return {
    codigo: String(raw.codigo ?? codigo),
    nombre: String(raw.nombre ?? codigo),
    descripcion: String(raw.descripcion ?? ''),
    nivelBase: (raw.nivelBase as RoleBaseLevel) || 'pendiente',
    permisosPorDefecto: normalizePermissionsMap(raw.permisosPorDefecto),
    esSistema: Boolean(raw.esSistema),
    creadoEn: String(raw.creadoEn ?? ''),
    actualizadoEn: String(raw.actualizadoEn ?? ''),
  };
}

function mapPerfilDoc(id: string, raw: Record<string, unknown>): UserProfileRecord {
  const rawAuthMethod = raw.authMethod === 'password' ? 'password' : 'google';
  return {
    id: String(raw.id ?? id),
    email: String(raw.email ?? ''),
    username: raw.username ? String(raw.username) : null,
    authMethod: raw.authMethod ? rawAuthMethod : undefined,
    nombreCompleto: String(raw.nombreCompleto ?? ''),
    rol: String(raw.rol ?? 'pendiente'),
    estado: (raw.estado as UserAccountStatus) || 'pendiente',
    permisosModulos: normalizePermissionsMap(raw.permisosModulos),
    observaciones: String(raw.observaciones ?? ''),
    autorizadoPor: raw.autorizadoPor ? String(raw.autorizadoPor) : null,
    autorizadoEn: raw.autorizadoEn ? String(raw.autorizadoEn) : null,
    debeCambiarPassword: Boolean(raw.debeCambiarPassword),
    creadoEn: String(raw.creadoEn ?? ''),
    actualizadoEn: String(raw.actualizadoEn ?? ''),
  };
}

function mergeWithDefaultRoles(remoteRoles: RoleDefinitionRecord[]): RoleDefinitionRecord[] {
  const byCode = new Map<string, RoleDefinitionRecord>();
  Object.values(DEFAULT_ROLE_FALLBACKS).forEach((role) => {
    byCode.set(role.codigo, role);
  });
  remoteRoles.forEach((role) => {
    byCode.set(role.codigo, role);
  });
  return Array.from(byCode.values()).sort((a, b) => {
    if (a.esSistema !== b.esSistema) return a.esSistema ? -1 : 1;
    return a.nombre.localeCompare(b.nombre, 'es');
  });
}

async function seedDefaultSystemRolesIfNeeded(existingRoles: RoleDefinitionRecord[]): Promise<void> {
  const existingCodes = new Set(existingRoles.map((r) => r.codigo));
  const defaults = Object.values(DEFAULT_ROLE_FALLBACKS).filter(
    (def) => !existingCodes.has(def.codigo)
  );
  if (defaults.length === 0) return;

  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  defaults.forEach((def) => {
    const ref = doc(db, ROLES_COLLECTION, def.codigo);
    batch.set(ref, {
      codigo: def.codigo,
      nombre: def.nombre,
      descripcion: def.descripcion,
      nivelBase: def.nivelBase,
      permisosPorDefecto: def.permisosPorDefecto,
      esSistema: true,
      creadoEn: nowIso,
      actualizadoEn: nowIso,
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ROLES_COLLECTION);
  }
}

export async function fetchAllRoles(options?: { force?: boolean }): Promise<RoleDefinitionRecord[]> {
  if (!options?.force) {
    const cached = clientMemoryCache.get<RoleDefinitionRecord[]>(ROLES_CACHE_KEY);
    if (cached) return cached;
  }
  try {
    const snap = await getDocs(query(collection(db, ROLES_COLLECTION), limit(100)));
    const list = snap.docs.map((d) => mapRoleDoc(d.id, d.data()));
    const merged = mergeWithDefaultRoles(list);
    clientMemoryCache.set(ROLES_CACHE_KEY, merged, NON_SENSITIVE_CACHE_TTL_MS);
    return merged;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ROLES_COLLECTION);
  }
}

export async function ensureCurrentUserProfile(user: User): Promise<{
  profile: UserProfileRecord;
  roles: RoleDefinitionRecord[];
}> {
  const userEmail = clampStr(user.email ?? '', 200);
  const displayName = clampStr(user.displayName || userEmail.split('@')[0] || 'Usuario EAAAM', 150);
  const nowIso = new Date().toISOString();
  const profileRef = doc(db, PROFILES_COLLECTION, user.uid);
  const bootstrapRef = doc(db, CONFIG_COLLECTION, 'bootstrap');

  let profile: UserProfileRecord;
  try {
    profile = await runTransaction(db, async (tx) => {
      const [profileSnap, bootstrapSnap] = await Promise.all([
        tx.get(profileRef),
        tx.get(bootstrapRef),
      ]);

      if (profileSnap.exists()) {
        const existing = mapPerfilDoc(profileSnap.id, profileSnap.data());
        const nextEmail = userEmail || existing.email;
        const nextName = displayName || existing.nombreCompleto;
        if (nextEmail !== existing.email || nextName !== existing.nombreCompleto) {
          tx.update(profileRef, {
            email: nextEmail,
            nombreCompleto: nextName,
            actualizadoEn: nowIso,
          });
          return {
            ...existing,
            email: nextEmail,
            nombreCompleto: nextName,
            actualizadoEn: nowIso,
          };
        }
        return existing;
      }

      const isPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
      if (!user.emailVerified && isPasswordProvider) {
        throw new Error(
          'Esta cuenta no tiene un perfil autorizado activo en el sistema. Solicita al administrador que la cree o autorice.'
        );
      }

      const isFirstBootstrap = !bootstrapSnap.exists();
      const shouldBeAdmin = isFirstBootstrap && user.emailVerified && !isPasswordProvider;

      const newProfilePayload = shouldBeAdmin
        ? {
            id: user.uid,
            email: userEmail,
            nombreCompleto: displayName,
            authMethod: 'google' as const,
            rol: 'administrador',
            estado: 'activo' as UserAccountStatus,
            permisosModulos: DEFAULT_ROLE_FALLBACKS.administrador.permisosPorDefecto,
            observaciones: 'Administrador principal inicializado automáticamente.',
            autorizadoPor: user.uid,
            autorizadoEn: nowIso,
            debeCambiarPassword: false,
            creadoEn: nowIso,
            actualizadoEn: nowIso,
          }
        : {
            id: user.uid,
            email: userEmail,
            nombreCompleto: displayName,
            authMethod: isPasswordProvider ? ('password' as const) : ('google' as const),
            rol: 'pendiente',
            estado: 'pendiente' as UserAccountStatus,
            permisosModulos: {},
            observaciones: '',
            autorizadoPor: null,
            autorizadoEn: null,
            debeCambiarPassword: false,
            creadoEn: nowIso,
            actualizadoEn: nowIso,
          };

      tx.set(profileRef, newProfilePayload);

      if (shouldBeAdmin) {
        tx.set(bootstrapRef, {
          adminUid: user.uid,
          adminEmail: userEmail,
          createdAt: nowIso,
        });
      }

      return mapPerfilDoc(user.uid, newProfilePayload);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${PROFILES_COLLECTION}/${user.uid}`);
  }

  let roles: RoleDefinitionRecord[] = mergeWithDefaultRoles([]);
  if (profile.estado === 'activo' && profile.rol !== 'pendiente') {
    roles = await fetchAllRoles();
    if (isProfileAdmin(profile, roles)) {
      const missingDefaults = Object.values(DEFAULT_ROLE_FALLBACKS).some(
        (def) => !roles.some((r) => r.codigo === def.codigo && r.creadoEn)
      );
      if (missingDefaults) {
        await seedDefaultSystemRolesIfNeeded(
          roles.filter((r) => Boolean(r.creadoEn))
        );
        roles = await fetchAllRoles();
      }
    }
  } else {
    try {
      const roleSnap = await getDoc(doc(db, ROLES_COLLECTION, sanitizeDocId(profile.rol)));
      if (roleSnap.exists()) {
        roles = mergeWithDefaultRoles([mapRoleDoc(roleSnap.id, roleSnap.data())]);
      }
    } catch {
      // Fallback a DEFAULT_ROLE_FALLBACKS para usuarios pendientes/bloqueados
    }
  }

  return { profile, roles };
}

export function sortUserProfiles(a: UserProfileRecord, b: UserProfileRecord): number {
  const aIsUsername =
    Boolean(a.username && a.username.trim().length > 0) ||
    a.email.toLowerCase().endsWith(`@${INTERNAL_USERNAME_DOMAIN}`);
  const bIsUsername =
    Boolean(b.username && b.username.trim().length > 0) ||
    b.email.toLowerCase().endsWith(`@${INTERNAL_USERNAME_DOMAIN}`);

  // Primera instancia: correos electrónicos arriba (false < true), usuarios debajo
  if (aIsUsername !== bIsUsername) {
    return aIsUsername ? 1 : -1;
  }

  // Segundo nivel: alfabéticamente por correo (si es correo) o por nombre de usuario (si es usuario)
  const aKey = aIsUsername
    ? (a.username?.trim() || a.email.split('@')[0] || '').toLowerCase()
    : a.email.trim().toLowerCase();
  const bKey = bIsUsername
    ? (b.username?.trim() || b.email.split('@')[0] || '').toLowerCase()
    : b.email.trim().toLowerCase();

  const cmp = aKey.localeCompare(bKey, 'es', { sensitivity: 'base' });
  if (cmp !== 0) return cmp;

  return a.nombreCompleto.localeCompare(b.nombreCompleto, 'es', { sensitivity: 'base' });
}

export async function fetchAllUserProfiles(): Promise<UserProfileRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, PROFILES_COLLECTION), limit(300)));
    return snap.docs
      .map((d) => mapPerfilDoc(d.id, d.data()))
      .sort(sortUserProfiles);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PROFILES_COLLECTION);
  }
}

export async function adminUpdateUserProfile(params: {
  userId: string;
  rol: string;
  estado: UserAccountStatus;
  permisosModulos: ModulePermissionsMap;
  observaciones?: string;
  debeCambiarPassword?: boolean;
  actorUserId?: string;
}): Promise<UserProfileRecord> {
  const path = `${PROFILES_COLLECTION}/${params.userId}`;
  const ref = doc(db, PROFILES_COLLECTION, params.userId);
  const nowIso = new Date().toISOString();

  try {
    const updatePayload: Record<string, unknown> = {
      rol: clampStr(params.rol, 64),
      estado: params.estado,
      permisosModulos: normalizePermissionsMap(params.permisosModulos),
      observaciones: clampStr(params.observaciones ?? '', 500),
      autorizadoPor: params.estado === 'activo' ? clampOptStr(params.actorUserId ?? null, 128) : null,
      autorizadoEn: params.estado === 'activo' ? nowIso : null,
      actualizadoEn: nowIso,
    };

    if (params.debeCambiarPassword !== undefined) {
      updatePayload.debeCambiarPassword = Boolean(params.debeCambiarPassword);
    }

    await updateDoc(ref, updatePayload);
    const updatedSnap = await getDoc(ref);
    if (!updatedSnap.exists()) {
      throw new Error('El perfil de usuario actualizado no fue encontrado.');
    }
    return mapPerfilDoc(updatedSnap.id, updatedSnap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSaveRole(params: {
  codigo: string;
  nombre: string;
  descripcion: string;
  nivelBase: Exclude<RoleBaseLevel, 'pendiente'>;
  permisosPorDefecto: ModulePermissionsMap;
}): Promise<RoleDefinitionRecord> {
  const cleanCode = sanitizeDocId(params.codigo.toLowerCase());
  const path = `${ROLES_COLLECTION}/${cleanCode}`;
  const ref = doc(db, ROLES_COLLECTION, cleanCode);
  const nowIso = new Date().toISOString();

  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    const isSystemRole =
      Boolean(existingData?.esSistema) ||
      ['pendiente', 'administrador', 'consultor', 'operador'].includes(cleanCode);

    const payload = {
      codigo: cleanCode,
      nombre: clampStr(params.nombre, 100),
      descripcion: clampStr(params.descripcion, 500),
      nivelBase: params.nivelBase,
      permisosPorDefecto: normalizePermissionsMap(params.permisosPorDefecto),
      esSistema: isSystemRole,
      creadoEn: existingData?.creadoEn ? String(existingData.creadoEn) : nowIso,
      actualizadoEn: nowIso,
    };

    await setDoc(ref, payload);
    clientMemoryCache.invalidate(ROLES_CACHE_KEY);
    return mapRoleDoc(cleanCode, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteRole(codigo: string): Promise<void> {
  const cleanCode = sanitizeDocId(codigo.toLowerCase());
  if (['pendiente', 'administrador', 'consultor', 'operador'].includes(cleanCode)) {
    throw new Error('Los roles base del sistema no pueden eliminarse.');
  }

  const profiles = await fetchAllUserProfiles();
  if (profiles.some((p) => p.rol === cleanCode)) {
    throw new Error('No se puede eliminar un rol que está asignado a uno o más usuarios.');
  }

  const path = `${ROLES_COLLECTION}/${cleanCode}`;
  try {
    await deleteDoc(doc(db, ROLES_COLLECTION, cleanCode));
    clientMemoryCache.invalidate(ROLES_CACHE_KEY);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminCreatePasswordUser(params: {
  identifier: string;
  password: string;
  nombreCompleto: string;
  rol: string;
  estado: UserAccountStatus;
  permisosModulos: ModulePermissionsMap;
  observaciones?: string;
  actorUserId: string;
}): Promise<UserProfileRecord> {
  const { authEmail, username } = resolveLoginIdentifierToEmail(params.identifier);
  const cleanName = clampStr(params.nombreCompleto, 150);
  if (cleanName.length < 2) {
    throw new Error('Ingresa el nombre completo del usuario (mínimo 2 caracteres).');
  }
  if (params.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }

  const secAuth = getSecondaryProvisionerAuth();
  let newUid = '';
  let authAlreadyExisted = false;

  try {
    const cred = await createUserWithEmailAndPassword(secAuth, authEmail, params.password);
    newUid = cred.user.uid;
    try {
      await updateProfile(cred.user, { displayName: cleanName });
    } catch {
      // No es bloqueante si falla actualizar displayName en Auth
    }
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
    if (code === 'auth/email-already-in-use') {
      authAlreadyExisted = true;
      // La cuenta ya existe en Firebase Authentication.
      // Intentamos autenticar con secAuth usando la contraseña proporcionada para obtener el UID y restaurar/crear el perfil en Firestore.
      try {
        const signCred = await signInWithEmailAndPassword(secAuth, authEmail, params.password);
        newUid = signCred.user.uid;
        try {
          await updateProfile(signCred.user, { displayName: cleanName });
        } catch {
          // No es bloqueante
        }
      } catch (loginErr) {
        const signCode =
          loginErr && typeof loginErr === 'object' && 'code' in loginErr
            ? String((loginErr as { code?: string }).code)
            : '';
        if (signCode === 'auth/wrong-password' || signCode === 'auth/invalid-credential') {
          throw new Error(
            `El correo "${authEmail}" ya está registrado en Firebase Authentication con una contraseña diferente. Para vincularlo y darlo de alta en la lista de usuarios, ingresa la contraseña correspondiente a esa cuenta, o envíale un correo de restablecimiento de contraseña.`
          );
        }
        if (signCode === 'auth/account-exists-with-different-credential') {
          throw new Error(
            `El correo "${authEmail}" ya está registrado en Firebase como cuenta de Google. Para que aparezca en la lista de usuarios, la persona solo debe presionar "Continuar con Google" en el inicio de sesión. Su perfil se creará automáticamente en estado "Pendiente" y podrás autorizarlo de inmediato.`
          );
        }
        throw new Error(
          `El usuario "${authEmail}" ya existe en Firebase Authentication pero no tiene perfil en Firestore. Si es una cuenta de Google, indícale al usuario que pulse "Continuar con Google".`
        );
      }
    } else if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'El método Correo/Contraseña aún no está habilitado en Firebase Console (Authentication → Sign-in method → Email/Password).'
      );
    } else if (code === 'auth/weak-password') {
      throw new Error('La contraseña es demasiado débil; utiliza al menos 6 caracteres.');
    } else if (code === 'auth/invalid-email') {
      throw new Error('El identificador de usuario o correo no tiene un formato válido.');
    } else {
      throw err instanceof Error ? err : new Error('No se pudo crear la cuenta en Firebase Authentication.');
    }
  } finally {
    await signOut(secAuth).catch(() => undefined);
  }

  const nowIso = new Date().toISOString();
  const defaultObs = authAlreadyExisted
    ? 'Perfil vinculado a cuenta existente de Firebase Authentication.'
    : '';
  const payload: UserProfileRecord = {
    id: newUid,
    email: authEmail,
    username,
    authMethod: 'password',
    nombreCompleto: cleanName,
    rol: clampStr(params.rol, 64),
    estado: params.estado,
    permisosModulos: normalizePermissionsMap(params.permisosModulos),
    observaciones: clampStr(params.observaciones?.trim() || defaultObs, 500),
    autorizadoPor: params.estado === 'activo' ? clampOptStr(params.actorUserId, 128) : null,
    autorizadoEn: params.estado === 'activo' ? nowIso : null,
    debeCambiarPassword: true,
    creadoEn: nowIso,
    actualizadoEn: nowIso,
  };

  try {
    await setDoc(doc(db, PROFILES_COLLECTION, newUid), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${PROFILES_COLLECTION}/${newUid}`);
  }
}

export async function completeFirstLoginPasswordChange(newPassword: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('No hay una sesión activa de usuario.');
  }
  const cleanPassword = newPassword.trim();
  if (!cleanPassword || cleanPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }

  // 1. Actualizar la contraseña en Firebase Authentication
  await updatePassword(currentUser, cleanPassword);

  // 2. Actualizar el documento de perfil en Firestore (único privilegio de modificación para el propio usuario)
  const nowIso = new Date().toISOString();
  const profileRef = doc(db, PROFILES_COLLECTION, currentUser.uid);
  try {
    await updateDoc(profileRef, {
      debeCambiarPassword: false,
      actualizadoEn: nowIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${PROFILES_COLLECTION}/${currentUser.uid}`);
  }
}

export async function adminSendPasswordResetEmail(identifier: string): Promise<string> {
  const { authEmail } = resolveLoginIdentifierToEmail(identifier);
  if (authEmail.endsWith(`@${INTERNAL_USERNAME_DOMAIN}`)) {
    throw new Error(
      'Esta cuenta interna no dispone de buzón de correo. Asigna una clave provisional desde Usuarios y Roles.'
    );
  }
  await sendPasswordResetEmail(auth, authEmail);
  return authEmail;
}

/**
 * Envío seguro de enlace de recuperación sin revelar si el correo está registrado.
 */
export async function requestPasswordResetEmail(email: string): Promise<void> {
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new Error('Ingresa un correo electrónico válido.');
  }
  if (clean.endsWith(`@${INTERNAL_USERNAME_DOMAIN}`)) {
    // Respuesta silenciosa para no filtrar cuentas internas
    return;
  }
  try {
    await sendPasswordResetEmail(auth, clean);
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
    if (code === 'auth/user-not-found' || code === 'auth/invalid-email') {
      // No revelar si el correo existe en la base de usuarios
      return;
    }
    throw err;
  }
}

function mapAuthPublicSettings(raw: Record<string, unknown> | undefined): AuthPublicSettings {
  if (!raw) return DEFAULT_AUTH_PUBLIC_SETTINGS;
  const timeout = Number(raw.sessionTimeoutMinutes);
  return {
    allowSelfRegistration: Boolean(raw.allowSelfRegistration),
    requireAdminApproval: raw.requireAdminApproval !== false,
    sessionTimeoutMinutes:
      Number.isFinite(timeout) && timeout >= 15 && timeout <= 480
        ? Math.round(timeout)
        : DEFAULT_AUTH_PUBLIC_SETTINGS.sessionTimeoutMinutes,
    supportContact:
      typeof raw.supportContact === 'string' && raw.supportContact.trim().length > 0
        ? raw.supportContact.trim().slice(0, 160)
        : DEFAULT_AUTH_PUBLIC_SETTINGS.supportContact,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
  };
}

export async function fetchAuthPublicSettings(options?: {
  force?: boolean;
}): Promise<AuthPublicSettings> {
  if (!options?.force) {
    const cached = clientMemoryCache.get<AuthPublicSettings>(AUTH_SETTINGS_CACHE_KEY);
    if (cached) return cached;
  }
  try {
    const snap = await getDoc(doc(db, CONFIG_COLLECTION, AUTH_PUBLIC_DOC_ID));
    const settings = snap.exists()
      ? mapAuthPublicSettings(snap.data())
      : DEFAULT_AUTH_PUBLIC_SETTINGS;
    clientMemoryCache.set(AUTH_SETTINGS_CACHE_KEY, settings, NON_SENSITIVE_CACHE_TTL_MS);
    return settings;
  } catch {
    return DEFAULT_AUTH_PUBLIC_SETTINGS;
  }
}

export function subscribeAuthPublicSettings(
  onUpdate: (settings: AuthPublicSettings) => void
): Unsubscribe {
  const ref = doc(db, CONFIG_COLLECTION, AUTH_PUBLIC_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      const next = snap.exists()
        ? mapAuthPublicSettings(snap.data())
        : DEFAULT_AUTH_PUBLIC_SETTINGS;
      clientMemoryCache.set(AUTH_SETTINGS_CACHE_KEY, next, NON_SENSITIVE_CACHE_TTL_MS);
      onUpdate(next);
    },
    () => {
      onUpdate(DEFAULT_AUTH_PUBLIC_SETTINGS);
    }
  );
}

export async function adminSaveAuthPublicSettings(
  next: Omit<AuthPublicSettings, 'updatedAt'>
): Promise<AuthPublicSettings> {
  const cleanTimeout = Math.max(15, Math.min(480, Math.round(next.sessionTimeoutMinutes || 60)));
  const payload: AuthPublicSettings = {
    allowSelfRegistration: Boolean(next.allowSelfRegistration),
    requireAdminApproval: true,
    sessionTimeoutMinutes: cleanTimeout,
    supportContact: clampStr(next.supportContact.trim() || DEFAULT_AUTH_PUBLIC_SETTINGS.supportContact, 160),
    updatedAt: new Date().toISOString(),
  };

  const path = `${CONFIG_COLLECTION}/${AUTH_PUBLIC_DOC_ID}`;
  try {
    await setDoc(doc(db, CONFIG_COLLECTION, AUTH_PUBLIC_DOC_ID), payload);
    clientMemoryCache.set(AUTH_SETTINGS_CACHE_KEY, payload, NON_SENSITIVE_CACHE_TTL_MS);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function selfRegisterWithEmail(params: {
  email: string;
  password: string;
  nombreCompleto: string;
}): Promise<void> {
  const publicSettings = await fetchAuthPublicSettings({ force: true });
  if (!publicSettings.allowSelfRegistration) {
    throw new Error('El registro público está deshabilitado por el administrador.');
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = clampStr(params.nombreCompleto, 150);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Ingresa un correo electrónico válido.');
  }
  if (cleanName.length < 2) {
    throw new Error('Ingresa tu nombre completo (mínimo 2 caracteres).');
  }
  if (params.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }

  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
  try {
    await updateProfile(cred.user, { displayName: cleanName });
  } catch {
    // No bloqueante
  }
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // El usuario podrá reenviar el correo desde la pantalla de verificación
  }
}

export async function resendVerificationEmail(): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('No hay una sesión activa.');
  }
  await sendEmailVerification(currentUser);
}

export async function updateOwnDisplayName(nombreCompleto: string): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('No hay una sesión activa de usuario.');
  }
  const cleanName = clampStr(nombreCompleto, 150);
  if (cleanName.length < 2) {
    throw new Error('El nombre debe tener al menos 2 caracteres.');
  }

  try {
    await updateProfile(currentUser, { displayName: cleanName });
  } catch {
    // Continuar actualizando el perfil en Firestore
  }

  const nowIso = new Date().toISOString();
  const path = `${PROFILES_COLLECTION}/${currentUser.uid}`;
  try {
    await updateDoc(doc(db, PROFILES_COLLECTION, currentUser.uid), {
      nombreCompleto: cleanName,
      actualizadoEn: nowIso,
    });
    return cleanName;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function changeOwnPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('No hay una sesión activa con correo y contraseña.');
  }
  if (!params.currentPassword) {
    throw new Error('Ingresa tu contraseña actual para confirmar el cambio.');
  }
  if (params.newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  if (params.currentPassword === params.newPassword) {
    throw new Error('La nueva contraseña debe ser diferente a la actual.');
  }

  const credential = EmailAuthProvider.credential(currentUser.email, params.currentPassword);
  await reauthenticateWithCredential(currentUser, credential);
  await updatePassword(currentUser, params.newPassword);

  const nowIso = new Date().toISOString();
  const path = `${PROFILES_COLLECTION}/${currentUser.uid}`;
  try {
    await updateDoc(doc(db, PROFILES_COLLECTION, currentUser.uid), {
      debeCambiarPassword: false,
      actualizadoEn: nowIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function clearAuthClientCache(): void {
  clientMemoryCache.clearAll();
}

export async function adminDeleteUserProfile(userId: string): Promise<void> {
  const cleanId = sanitizeDocId(userId);
  const path = `${PROFILES_COLLECTION}/${cleanId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, PROFILES_COLLECTION, cleanId));
    batch.delete(doc(db, PRESENCE_COLLECTION, cleanId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCurrentUserProfileAndRoles(
  userId: string,
  onProfileUpdate: (profile: UserProfileRecord | null) => void,
  onRolesUpdate: (roles: RoleDefinitionRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const profileRef = doc(db, PROFILES_COLLECTION, sanitizeDocId(userId));
  const rolesQuery = query(collection(db, ROLES_COLLECTION), limit(100));

  let unsubRoles: Unsubscribe | null = null;
  let lastCanListRoles = false;

  const startRolesListener = () => {
    if (unsubRoles) return;
    unsubRoles = onSnapshot(
      rolesQuery,
      (snap) => {
        const list = snap.docs.map((d) => mapRoleDoc(d.id, d.data()));
        onRolesUpdate(mergeWithDefaultRoles(list));
      },
      (err) => {
        console.warn('No se pudieron escuchar los roles en tiempo real:', err);
        if (onError) onError(err);
      }
    );
  };

  const stopRolesListener = () => {
    if (unsubRoles) {
      unsubRoles();
      unsubRoles = null;
    }
  };

  const unsubProfile = onSnapshot(
    profileRef,
    (snap) => {
      if (!snap.exists()) {
        lastCanListRoles = false;
        stopRolesListener();
        onProfileUpdate(null);
        onRolesUpdate(mergeWithDefaultRoles([]));
        return;
      }

      const mapped = mapPerfilDoc(snap.id, snap.data());
      onProfileUpdate(mapped);

      const canListRoles = mapped.estado === 'activo' && mapped.rol !== 'pendiente';
      if (canListRoles && !lastCanListRoles) {
        lastCanListRoles = true;
        startRolesListener();
      } else if (!canListRoles && lastCanListRoles) {
        lastCanListRoles = false;
        stopRolesListener();
        onRolesUpdate(mergeWithDefaultRoles([]));
      }
    },
    (err) => {
      console.error('Error al escuchar perfil del usuario:', err);
      if (onError) onError(err);
    }
  );

  return () => {
    unsubProfile();
    stopRolesListener();
  };
}

export function subscribeAllUserProfilesAndRoles(
  onProfilesUpdate: (profiles: UserProfileRecord[]) => void,
  onRolesUpdate: (roles: RoleDefinitionRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const unsubProfiles = onSnapshot(
    query(collection(db, PROFILES_COLLECTION), limit(300)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapPerfilDoc(d.id, d.data()))
        .sort(sortUserProfiles);
      onProfilesUpdate(list);
    },
    (err) => {
      console.error('Error al sincronizar lista de usuarios:', err);
      if (onError) onError(err);
    }
  );

  const unsubRoles = onSnapshot(
    query(collection(db, ROLES_COLLECTION), limit(100)),
    (snap) => {
      const list = snap.docs.map((d) => mapRoleDoc(d.id, d.data()));
      onRolesUpdate(mergeWithDefaultRoles(list));
    },
    (err) => {
      console.error('Error al sincronizar roles:', err);
      if (onError) onError(err);
    }
  );

  return () => {
    unsubProfiles();
    unsubRoles();
  };
}
