import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Lock,
  LockOpen,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { KpiCard } from '../../components/ui/KpiCard';
import { Modal } from '../../components/ui/Modal';
import {
  adminCreatePasswordUser,
  adminDeleteRole,
  adminDeleteUserProfile,
  adminSaveAuthPublicSettings,
  adminSaveRole,
  adminSendPasswordResetEmail,
  adminUpdateUserProfile,
  fetchAllRoles,
  fetchAllUserProfiles,
  fetchAuthPublicSettings,
  sortUserProfiles,
  subscribeAllUserProfilesAndRoles,
} from '../../services/authProfileRepository';
import { useAppData } from '../../context/AppDataContext';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import { fetchAuditEventsDb, recordAuditSafely } from '../../services/auditRepository';
import {
  fetchPeriodosCerradosDb,
  setPeriodoCerradoTransactionDb,
} from '../../services/periodosRepository';
import {
  ACCOUNT_STATUS_LABELS,
  BASE_LEVEL_LABELS,
  CONFIGURABLE_MODULES,
  DEFAULT_AUTH_PUBLIC_SETTINGS,
  MIN_PASSWORD_LENGTH,
  findRoleDefinition,
  getRoleBadgeClass,
  type AuthPublicSettings,
  type ModuleAccessLevel,
  type ModulePermissionsMap,
  type RoleBaseLevel,
  type RoleDefinitionRecord,
  type UserAccountStatus,
  type UserProfileRecord,
} from '../../types/auth';
import type { AuditActionType, AuditEventRecord, AuditModuleId } from '../../types/audit';
import type { ModuleId } from '../../types/navigation';
import {
  PERIODO_MODULOS_ALL,
  PERIODO_MODULO_LABELS,
  buildAccountingPeriodId,
  formatAccountingPeriodLabel,
  type PeriodoCerradoRecord,
  type PeriodoModuloId,
} from '../../types/periodos';
import { formatFullAuditDateTime, formatShortAuditDate } from '../../utils/auditFormat';
import { escapeCsvCell } from '../../utils/exportSanitize';
import { BackupRestorePanel } from './components/BackupRestorePanel';

interface UsuariosViewProps {
  currentUserId: string;
  currentUserLabel?: string;
  onRolesChanged?: (roles: RoleDefinitionRecord[]) => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

const AUDIT_MODULE_LABELS: Record<AuditModuleId, string> = {
  electricidad: 'Electricidad',
  control_combustible: 'Control de Combustible',
  distribuciones: 'Distribuciones',
  grupo_electrogeno: 'Grupo Electrógeno',
  operaciones: 'Operaciones',
  generales: 'Generales',
  usuarios: 'Usuarios y Seguridad',
};

const AUDIT_ACTION_BADGE_CLASSES: Record<AuditActionType, string> = {
  CREAR: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  EDITAR: 'border-blue-200 bg-blue-50 text-blue-800',
  ELIMINAR: 'border-red-200 bg-red-50 text-red-800',
  IMPORTAR: 'border-cyan-200 bg-cyan-50 text-cyan-800',
  CERRAR: 'border-amber-200 bg-amber-50 text-amber-800',
  REABRIR: 'border-purple-200 bg-purple-50 text-purple-800',
  CONFIG: 'border-slate-300 bg-slate-100 text-slate-800',
};

function buildRoleDefaultPermissions(roleDef: RoleDefinitionRecord): ModulePermissionsMap {
  const next: ModulePermissionsMap = {};
  CONFIGURABLE_MODULES.forEach((mod) => {
    if (roleDef.nivelBase === 'administrador') {
      next[mod.id] = mod.supportsWrite ? 'escritura' : 'lectura';
    } else if (roleDef.nivelBase === 'pendiente') {
      next[mod.id] = 'ninguno';
    } else {
      const defVal = roleDef.permisosPorDefecto[mod.id] ?? 'ninguno';
      if (roleDef.nivelBase === 'consultor') {
        next[mod.id] = defVal === 'ninguno' ? 'ninguno' : 'lectura';
      } else {
        next[mod.id] = !mod.supportsWrite && defVal === 'escritura' ? 'lectura' : defVal;
      }
    }
  });
  return next;
}

function buildUserEffectivePermissionsDraft(
  user: UserProfileRecord,
  roleDef: RoleDefinitionRecord
): ModulePermissionsMap {
  const defaults = buildRoleDefaultPermissions(roleDef);
  if (user.rol !== roleDef.codigo) {
    return defaults;
  }
  const merged: ModulePermissionsMap = { ...defaults };
  CONFIGURABLE_MODULES.forEach((mod) => {
    const val = user.permisosModulos[mod.id];
    if (val) {
      if (roleDef.nivelBase === 'consultor') {
        merged[mod.id] = val === 'ninguno' ? 'ninguno' : 'lectura';
      } else {
        merged[mod.id] = !mod.supportsWrite && val === 'escritura' ? 'lectura' : val;
      }
    }
  });
  return merged;
}

function countAccessSummary(
  user: UserProfileRecord,
  roleDef: RoleDefinitionRecord
): { lectura: number; escritura: number } {
  if (roleDef.nivelBase === 'administrador') {
    const writableCount = CONFIGURABLE_MODULES.filter((m) => m.supportsWrite).length;
    return {
      lectura: CONFIGURABLE_MODULES.length - writableCount,
      escritura: writableCount,
    };
  }
  if (roleDef.nivelBase === 'pendiente' || user.estado !== 'activo') {
    return { lectura: 0, escritura: 0 };
  }
  let lectura = 0;
  let escritura = 0;
  CONFIGURABLE_MODULES.forEach((mod) => {
    const lvl = user.permisosModulos[mod.id] ?? roleDef.permisosPorDefecto[mod.id] ?? 'ninguno';
    if (roleDef.nivelBase === 'consultor') {
      if (lvl === 'lectura' || lvl === 'escritura') lectura += 1;
    } else {
      if (lvl === 'escritura') escritura += 1;
      else if (lvl === 'lectura') lectura += 1;
    }
  });
  return { lectura, escritura };
}

export function UsuariosView({
  currentUserId,
  currentUserLabel = 'Administrador',
  onRolesChanged,
  onNotify,
}: UsuariosViewProps) {
  const { periodosCerrados, setPeriodosCerrados, reloadAll } = useAppData();
  const [activeTab, setActiveTab] = useState<
    'usuarios' | 'roles' | 'config' | 'periodos' | 'respaldo' | 'auditoria'
  >('usuarios');
  const [profiles, setProfiles] = useState<UserProfileRecord[]>([]);
  const [roles, setRoles] = useState<RoleDefinitionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'todos' | UserAccountStatus>('todos');
  const [search, setSearch] = useState('');
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  // Modal de configuración de rol y permisos por módulo de un usuario
  const [editingUser, setEditingUser] = useState<UserProfileRecord | null>(null);
  const [modalRoleCode, setModalRoleCode] = useState<string>('operador');
  const [modalStatus, setModalStatus] = useState<UserAccountStatus>('activo');
  const [modalPermissions, setModalPermissions] = useState<ModulePermissionsMap>({});
  const [modalObservations, setModalObservations] = useState('');
  const [modalMustChangePassword, setModalMustChangePassword] = useState<boolean>(false);

  const [deleteUserTarget, setDeleteUserTarget] = useState<UserProfileRecord | null>(null);

  // Modal de creación de usuario con contraseña
  const [createUserModalOpen, setCreateUserModalOpen] = useState(false);
  const [createIdentifier, setCreateIdentifier] = useState('');
  const [createFullName, setCreateFullName] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createShowPassword, setCreateShowPassword] = useState(false);
  const [createRoleCode, setCreateRoleCode] = useState('operador');
  const [createStatus, setCreateStatus] = useState<UserAccountStatus>('activo');
  const [createPermissions, setCreatePermissions] = useState<ModulePermissionsMap>({});
  const [createObservations, setCreateObservations] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);
  const [createUserError, setCreateUserError] = useState<string | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  // Modal de creación / edición de roles
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleIsNew, setRoleIsNew] = useState(true);
  const [roleCodigo, setRoleCodigo] = useState('');
  const [roleNombre, setRoleNombre] = useState('');
  const [roleDescripcion, setRoleDescripcion] = useState('');
  const [roleNivelBase, setRoleNivelBase] = useState<Exclude<RoleBaseLevel, 'pendiente'>>('operador');
  const [roleDefaultPerms, setRoleDefaultPerms] = useState<ModulePermissionsMap>({});
  const [roleSaving, setRoleSaving] = useState(false);
  const [deleteRoleTarget, setDeleteRoleTarget] = useState<RoleDefinitionRecord | null>(null);

  // Configuración pública de acceso y sesiones
  const [authSettings, setAuthSettings] = useState<AuthPublicSettings>(DEFAULT_AUTH_PUBLIC_SETTINGS);
  const [savingConfig, setSavingConfig] = useState(false);

  // Bitácora centralizada de Auditoría
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditLoadedOnce, setAuditLoadedOnce] = useState(false);
  const [auditModuleFilter, setAuditModuleFilter] = useState<'todos' | AuditModuleId>('todos');
  const [auditActionFilter, setAuditActionFilter] = useState<'todos' | AuditActionType>('todos');
  const [auditUserFilter, setAuditUserFilter] = useState<string>('todos');
  const [auditSensitiveOnly, setAuditSensitiveOnly] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditFromDate, setAuditFromDate] = useState('');
  const [auditToDate, setAuditToDate] = useState('');
  const [selectedAuditEvent, setSelectedAuditEvent] = useState<AuditEventRecord | null>(null);

  // Gestión de períodos contables cerrados
  const nowForPeriod = new Date();
  const [periodYear, setPeriodYear] = useState<number>(nowForPeriod.getFullYear());
  const [periodMonth, setPeriodMonth] = useState<number>(nowForPeriod.getMonth() + 1);
  const [periodModulos, setPeriodModulos] = useState<PeriodoModuloId[]>([...PERIODO_MODULOS_ALL]);
  const [periodMotivo, setPeriodMotivo] = useState('');
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [periodRefreshing, setPeriodRefreshing] = useState(false);

  const selectedPeriodId = buildAccountingPeriodId(periodYear, periodMonth);
  const existingSelectedPeriod = useMemo(
    () => periodosCerrados.find((p) => p.id === selectedPeriodId) ?? null,
    [periodosCerrados, selectedPeriodId]
  );

  const periodYearOptions = useMemo(() => {
    const years = new Set<number>();
    const currentYr = new Date().getFullYear();
    for (let y = currentYr - 3; y <= currentYr + 2; y += 1) years.add(y);
    periodosCerrados.forEach((p) => {
      if (Number.isInteger(p.year)) years.add(p.year);
    });
    years.add(periodYear);
    return Array.from(years).sort((a, b) => b - a);
  }, [periodYear, periodosCerrados]);

  const refreshPeriodos = useCallback(async () => {
    setPeriodRefreshing(true);
    try {
      const latest = await fetchPeriodosCerradosDb();
      setPeriodosCerrados(latest);
    } catch (err) {
      onNotify(
        'Error al actualizar períodos',
        formatReadableFirebaseError(err, 'No se pudieron recargar los períodos contables.'),
        'error'
      );
    } finally {
      setPeriodRefreshing(false);
    }
  }, [onNotify, setPeriodosCerrados]);

  const handleTogglePeriodModule = (modId: PeriodoModuloId) => {
    setPeriodModulos((prev) =>
      prev.includes(modId) ? prev.filter((item) => item !== modId) : [...prev, modId]
    );
  };

  const handleApplyPeriodAction = async (cerrado: boolean, target?: PeriodoCerradoRecord) => {
    const targetYear = target ? target.year : periodYear;
    const targetMonth = target ? target.month : periodMonth;
    const targetId = buildAccountingPeriodId(targetYear, targetMonth);
    const modulosToSave = target
      ? target.modulosBloqueados
      : periodModulos.length > 0
        ? periodModulos
        : [...PERIODO_MODULOS_ALL];

    if (cerrado && modulosToSave.length === 0) {
      onNotify(
        'Selecciona al menos un módulo',
        'Marca al menos un módulo operativo para bloquear durante el cierre del período.',
        'warning'
      );
      return;
    }

    setSavingPeriod(true);
    try {
      const saved = await setPeriodoCerradoTransactionDb({
        year: targetYear,
        month: targetMonth,
        cerrado,
        motivo: target
          ? cerrado
            ? target.motivo || 'Re-cierre contable mensual'
            : periodMotivo.trim() || `Reapertura autorizada desde panel (${target.motivo || 'sin motivo previo'})`
          : periodMotivo.trim(),
        modulosBloqueados: modulosToSave,
        actorName: currentUserLabel,
      });

      setPeriodosCerrados((prev) => {
        const next = prev.filter((p) => p.id !== saved.id);
        return [saved, ...next].sort((a, b) => b.id.localeCompare(a.id));
      });
      if (!target) {
        setPeriodMotivo('');
      }

      const modLabels = saved.modulosBloqueados.map((m) => PERIODO_MODULO_LABELS[m]).join(', ');
      recordAuditSafely({
        module: 'usuarios',
        entity: 'Período contable',
        recordId: saved.id,
        action: cerrado ? 'CERRAR' : 'REABRIR',
        sensitive: true,
        summary: cerrado
          ? `Cerrado período ${formatAccountingPeriodLabel(saved.id)} (${saved.id}) para: ${modLabels}`
          : `Reabierto período ${formatAccountingPeriodLabel(saved.id)} (${saved.id})`,
        actorName: currentUserLabel,
        metadata: {
          periodId: saved.id,
          cerrado: saved.cerrado,
          modulosBloqueados: saved.modulosBloqueados,
          motivo: saved.motivo,
        },
      });

      onNotify(
        cerrado
          ? `Período ${formatAccountingPeriodLabel(targetId)} cerrado`
          : `Período ${formatAccountingPeriodLabel(targetId)} reabierto`,
        cerrado
          ? `Bloqueadas las escrituras para: ${modLabels}.`
          : 'El período quedó habilitado nuevamente para registros y ajustes.',
        cerrado ? 'warning' : 'success'
      );
    } catch (err) {
      onNotify(
        cerrado ? 'No se pudo cerrar el período' : 'No se pudo reabrir el período',
        formatReadableFirebaseError(err, 'Error al actualizar el estado del período contable.'),
        'error'
      );
    } finally {
      setSavingPeriod(false);
    }
  };

  const loadAuditEvents = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const items = await fetchAuditEventsDb(500);
      setAuditEvents(items);
      setAuditLoadedOnce(true);
    } catch (err) {
      setAuditError(
        formatReadableFirebaseError(err, 'No se pudo cargar el historial de auditoría desde Firestore.')
      );
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'auditoria' && !auditLoadedOnce) {
      void loadAuditEvents();
    }
  }, [activeTab, auditLoadedOnce, loadAuditEvents]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [userList, roleList, settings] = await Promise.all([
        fetchAllUserProfiles(),
        fetchAllRoles({ force: true }),
        fetchAuthPublicSettings({ force: true }),
      ]);
      setProfiles(userList);
      setRoles(roleList);
      setAuthSettings(settings);
      onRolesChanged?.(roleList);
    } catch (err) {
      setErrorMsg(
        formatReadableFirebaseError(err, 'No se pudieron cargar usuarios y roles desde Firestore.')
      );
    } finally {
      setLoading(false);
    }
  }, [onRolesChanged]);

  useEffect(() => {
    void fetchAuthPublicSettings().then((settings) => {
      setAuthSettings(settings);
    });
  }, []);

  const handleSaveAuthSettings = async () => {
    setSavingConfig(true);
    try {
      const saved = await adminSaveAuthPublicSettings({
        allowSelfRegistration: authSettings.allowSelfRegistration,
        requireAdminApproval: true,
        sessionTimeoutMinutes: authSettings.sessionTimeoutMinutes,
        supportContact: authSettings.supportContact,
      });
      setAuthSettings(saved);
      recordAuditSafely({
        module: 'usuarios',
        entity: 'Configuración de acceso',
        recordId: 'auth_public_settings',
        action: 'CONFIG',
        sensitive: true,
        summary: `Actualizada política de acceso (auto-registro: ${saved.allowSelfRegistration ? 'Sí' : 'No'}, expiración: ${saved.sessionTimeoutMinutes} min)`,
        actorName: currentUserLabel,
      });
      onNotify(
        'Configuración guardada',
        'Las políticas de registro y expiración de sesión quedaron actualizadas.',
        'success'
      );
    } catch (err) {
      onNotify(
        'No se pudo guardar',
        formatReadableFirebaseError(err, 'Error al actualizar la configuración de acceso.'),
        'error'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAdminSendReset = async (email: string) => {
    setSendingReset(true);
    try {
      const targetEmail = await adminSendPasswordResetEmail(email);
      onNotify(
        'Enlace enviado',
        `Se envió un correo de recuperación de contraseña a ${targetEmail}.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'No se pudo enviar el correo',
        formatReadableFirebaseError(err, 'Verifica que el usuario tenga un correo válido.'),
        'error'
      );
    } finally {
      setSendingReset(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setErrorMsg(null);
    let profilesReady = false;
    let rolesReady = false;

    const finishIfReady = () => {
      if (profilesReady && rolesReady) {
        setLoading(false);
      }
    };

    const unsub = subscribeAllUserProfilesAndRoles(
      (userList) => {
        setProfiles(userList);
        profilesReady = true;
        finishIfReady();
      },
      (roleList) => {
        setRoles(roleList);
        onRolesChanged?.(roleList);
        rolesReady = true;
        finishIfReady();
      },
      (err) => {
        setErrorMsg(
          formatReadableFirebaseError(err, 'No se pudieron sincronizar usuarios y roles desde Firestore.')
        );
        setLoading(false);
      }
    );

    return unsub;
  }, [onRolesChanged]);

  const assignableRoles = useMemo(
    () => roles.filter((r) => r.nivelBase !== 'pendiente'),
    [roles]
  );

  const stats = useMemo(() => {
    return {
      total: profiles.length,
      pendientes: profiles.filter((p) => {
        const rd = findRoleDefinition(p.rol, roles);
        return p.estado === 'pendiente' || rd.nivelBase === 'pendiente';
      }).length,
      activos: profiles.filter((p) => {
        const rd = findRoleDefinition(p.rol, roles);
        return p.estado === 'activo' && rd.nivelBase !== 'pendiente';
      }).length,
      bloqueados: profiles.filter((p) => p.estado === 'bloqueado').length,
    };
  }, [profiles, roles]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      const rd = findRoleDefinition(p.rol, roles);
      const isPending = p.estado === 'pendiente' || rd.nivelBase === 'pendiente';
      if (statusFilter !== 'todos') {
        if (statusFilter === 'pendiente') {
          if (!isPending) return false;
        } else if (p.estado !== statusFilter) {
          return false;
        }
      }
      if (q) {
        const hay = `${p.email} ${p.username ?? ''} ${p.nombreCompleto} ${rd.nombre}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort(sortUserProfiles);
  }, [profiles, roles, search, statusFilter]);

  const openCreateUserModal = () => {
    const defaultRole =
      assignableRoles.find((r) => r.codigo === 'operador') ??
      assignableRoles[0] ??
      findRoleDefinition('operador', roles);
    setCreateIdentifier('');
    setCreateFullName('');
    setCreatePassword('');
    setCreateShowPassword(false);
    setCreateRoleCode(defaultRole.codigo);
    setCreateStatus('activo');
    setCreatePermissions(buildRoleDefaultPermissions(defaultRole));
    setCreateObservations('');
    setCreateUserError(null);
    setCreateUserModalOpen(true);
  };

  const handleCreateUserRoleChange = (nextRoleCode: string) => {
    setCreateRoleCode(nextRoleCode);
    const nextRoleDef = findRoleDefinition(nextRoleCode, roles);
    setCreatePermissions(buildRoleDefaultPermissions(nextRoleDef));
  };

  const handleSaveNewPasswordUser = async () => {
    setCreateUserError(null);
    const roleDef = findRoleDefinition(createRoleCode, roles);
    const finalPermissions: ModulePermissionsMap = {};

    CONFIGURABLE_MODULES.forEach((mod) => {
      if (roleDef.nivelBase === 'administrador') {
        finalPermissions[mod.id] = mod.supportsWrite ? 'escritura' : 'lectura';
      } else if (roleDef.nivelBase === 'consultor') {
        const chosen = createPermissions[mod.id] ?? 'ninguno';
        finalPermissions[mod.id] = chosen === 'ninguno' ? 'ninguno' : 'lectura';
      } else {
        const chosen = createPermissions[mod.id] ?? 'ninguno';
        finalPermissions[mod.id] = !mod.supportsWrite && chosen === 'escritura' ? 'lectura' : chosen;
      }
    });

    setCreatingUser(true);
    try {
      const created = await adminCreatePasswordUser({
        identifier: createIdentifier,
        password: createPassword,
        nombreCompleto: createFullName,
        rol: createRoleCode,
        estado: createStatus,
        permisosModulos: finalPermissions,
        observaciones: createObservations.trim(),
        actorUserId: currentUserId,
      });
      setProfiles((prev) => [...prev.filter((p) => p.id !== created.id), created]);
      setCreateUserModalOpen(false);
      recordAuditSafely({
        module: 'usuarios',
        entity: 'Usuario',
        recordId: created.id,
        action: 'CREAR',
        sensitive: true,
        summary: `Creado usuario ${created.username ? `@${created.username}` : created.email} (${created.nombreCompleto}) · Rol ${roleDef.nombre}`,
        actorName: currentUserLabel,
        metadata: { rol: created.rol, estado: created.estado },
      });
      onNotify(
        'Usuario creado y autorizado',
        `${created.username ? `@${created.username}` : created.email} · Rol ${roleDef.nombre} listo para iniciar sesión.`,
        'success'
      );
    } catch (err) {
      const msg = formatReadableFirebaseError(err, 'No se pudo crear el usuario.');
      setCreateUserError(msg);
      onNotify('No se pudo crear el usuario', msg, 'error');
    } finally {
      setCreatingUser(false);
    }
  };

  const openUserConfigModal = (user: UserProfileRecord) => {
    const initialRoleCode =
      findRoleDefinition(user.rol, roles).nivelBase === 'pendiente'
        ? assignableRoles.find((r) => r.codigo === 'operador')?.codigo ??
          assignableRoles[0]?.codigo ??
          'operador'
        : user.rol;
    const roleDef = findRoleDefinition(initialRoleCode, roles);
    setEditingUser(user);
    setModalRoleCode(initialRoleCode);
    setModalStatus(user.estado === 'bloqueado' ? 'activo' : 'activo');
    setModalPermissions(buildUserEffectivePermissionsDraft(user, roleDef));
    setModalObservations(user.observaciones);
    setModalMustChangePassword(Boolean(user.debeCambiarPassword));
  };

  const handleModalRoleChange = (nextRoleCode: string) => {
    setModalRoleCode(nextRoleCode);
    const nextRoleDef = findRoleDefinition(nextRoleCode, roles);
    setModalPermissions(buildRoleDefaultPermissions(nextRoleDef));
  };

  const handleSetModalModulePerm = (moduleId: ModuleId, level: ModuleAccessLevel) => {
    setModalPermissions((prev) => ({ ...prev, [moduleId]: level }));
  };

  const handleSaveUserModal = async () => {
    if (!editingUser) return;
    const roleDef = findRoleDefinition(modalRoleCode, roles);
    const finalPermissions: ModulePermissionsMap = {};

    CONFIGURABLE_MODULES.forEach((mod) => {
      if (roleDef.nivelBase === 'administrador') {
        finalPermissions[mod.id] = mod.supportsWrite ? 'escritura' : 'lectura';
      } else if (roleDef.nivelBase === 'consultor') {
        const chosen = modalPermissions[mod.id] ?? 'ninguno';
        finalPermissions[mod.id] = chosen === 'ninguno' ? 'ninguno' : 'lectura';
      } else {
        const chosen = modalPermissions[mod.id] ?? 'ninguno';
        finalPermissions[mod.id] = !mod.supportsWrite && chosen === 'escritura' ? 'lectura' : chosen;
      }
    });

    setSavingUserId(editingUser.id);
    try {
      const updated = await adminUpdateUserProfile({
        userId: editingUser.id,
        rol: modalRoleCode,
        estado: modalStatus,
        permisosModulos: finalPermissions,
        observaciones: modalObservations.trim(),
        debeCambiarPassword: modalMustChangePassword,
        actorUserId: currentUserId,
      });
      setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setEditingUser(null);
      recordAuditSafely({
        module: 'usuarios',
        entity: 'Permisos y rol de usuario',
        recordId: updated.id,
        action: 'EDITAR',
        sensitive: true,
        summary: `Actualizado acceso de ${updated.email} · Rol ${roleDef.nombre} · Estado ${ACCOUNT_STATUS_LABELS[updated.estado]}`,
        actorName: currentUserLabel,
        metadata: { rol: updated.rol, estado: updated.estado },
      });
      onNotify(
        'Usuario autorizado y configurado',
        `${updated.email} · Rol ${roleDef.nombre} guardado correctamente.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al actualizar permisos',
        formatReadableFirebaseError(err, 'No se pudo guardar la configuración en Firestore.'),
        'error'
      );
    } finally {
      setSavingUserId(null);
    }
  };

  const handleBlockUser = async (user: UserProfileRecord) => {
    setSavingUserId(user.id);
    try {
      const updated = await adminUpdateUserProfile({
        userId: user.id,
        rol: 'pendiente',
        estado: 'bloqueado',
        permisosModulos: {},
        actorUserId: currentUserId,
      });
      setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      recordAuditSafely({
        module: 'usuarios',
        entity: 'Bloqueo de usuario',
        recordId: updated.id,
        action: 'EDITAR',
        sensitive: true,
        summary: `Bloqueado acceso de ${updated.email}`,
        actorName: currentUserLabel,
      });
      onNotify('Acceso bloqueado', `Se suspendió el acceso de ${updated.email}.`, 'warning');
    } catch (err) {
      onNotify(
        'No se pudo bloquear',
        formatReadableFirebaseError(err, 'Error al actualizar usuario.'),
        'error'
      );
    } finally {
      setSavingUserId(null);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setSavingUserId(deleteUserTarget.id);
    try {
      await adminDeleteUserProfile(deleteUserTarget.id);
      setProfiles((prev) => prev.filter((p) => p.id !== deleteUserTarget.id));
      recordAuditSafely({
        module: 'usuarios',
        entity: 'Usuario',
        recordId: deleteUserTarget.id,
        action: 'ELIMINAR',
        sensitive: true,
        summary: `Eliminado perfil de acceso de ${deleteUserTarget.email}`,
        actorName: currentUserLabel,
      });
      onNotify(
        'Perfil eliminado',
        `Se eliminó el perfil y presencia de ${deleteUserTarget.email}. Si deseas impedir que vuelva a solicitar acceso, usa "Bloquear" o elimina su cuenta en Firebase Console.`,
        'info'
      );
      setDeleteUserTarget(null);
    } catch (err) {
      onNotify(
        'Error al eliminar',
        err instanceof Error ? err.message : 'No se pudo eliminar el perfil.',
        'error'
      );
    } finally {
      setSavingUserId(null);
    }
  };

  const openNewRoleModal = () => {
    setRoleIsNew(true);
    setRoleCodigo('');
    setRoleNombre('');
    setRoleDescripcion('');
    setRoleNivelBase('operador');
    setRoleDefaultPerms({
      dashboard: 'lectura',
      generales: 'lectura',
      reportes: 'lectura',
    });
    setRoleModalOpen(true);
  };

  const openEditRoleModal = (role: RoleDefinitionRecord) => {
    setRoleIsNew(false);
    setRoleCodigo(role.codigo);
    setRoleNombre(role.nombre);
    setRoleDescripcion(role.descripcion);
    setRoleNivelBase(role.nivelBase === 'pendiente' ? 'operador' : role.nivelBase);
    setRoleDefaultPerms(buildRoleDefaultPermissions(role));
    setRoleModalOpen(true);
  };

  const handleSaveRoleModal = async () => {
    const cleanName = roleNombre.trim();
    const rawCode = roleIsNew
      ? (roleCodigo.trim() || cleanName)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '')
      : roleCodigo;

    if (cleanName.length < 2 || rawCode.length < 2) {
      onNotify(
        'Datos incompletos',
        'Indica un nombre válido (y código alfanumérico) para el rol.',
        'warning'
      );
      return;
    }

    const sanitizedPerms: ModulePermissionsMap = {};
    CONFIGURABLE_MODULES.forEach((mod) => {
      if (roleNivelBase === 'administrador') {
        sanitizedPerms[mod.id] = mod.supportsWrite ? 'escritura' : 'lectura';
      } else if (roleNivelBase === 'consultor') {
        const v = roleDefaultPerms[mod.id] ?? 'ninguno';
        sanitizedPerms[mod.id] = v === 'ninguno' ? 'ninguno' : 'lectura';
      } else {
        const v = roleDefaultPerms[mod.id] ?? 'ninguno';
        sanitizedPerms[mod.id] = !mod.supportsWrite && v === 'escritura' ? 'lectura' : v;
      }
    });

    setRoleSaving(true);
    try {
      const saved = await adminSaveRole({
        codigo: rawCode,
        nombre: cleanName,
        descripcion: roleDescripcion.trim(),
        nivelBase: roleNivelBase,
        permisosPorDefecto: sanitizedPerms,
      });
      setRoles((prev) => {
        const exists = prev.some((r) => r.codigo === saved.codigo);
        const next = exists
          ? prev.map((r) => (r.codigo === saved.codigo ? saved : r))
          : [...prev, saved];
        onRolesChanged?.(next);
        return next;
      });
      setRoleModalOpen(false);
      recordAuditSafely({
        module: 'usuarios',
        entity: 'Rol de acceso',
        recordId: saved.codigo,
        action: 'CONFIG',
        sensitive: true,
        summary: `${roleIsNew ? 'Creado' : 'Actualizado'} rol "${saved.nombre}" (${saved.codigo}) · Base ${BASE_LEVEL_LABELS[saved.nivelBase]}`,
        actorName: currentUserLabel,
      });
      onNotify('Rol guardado', `El rol "${saved.nombre}" quedó disponible para asignarse.`, 'success');
    } catch (err) {
      onNotify(
        'Error al guardar rol',
        formatReadableFirebaseError(err, 'No se pudo guardar el rol en Firestore.'),
        'error'
      );
    } finally {
      setRoleSaving(false);
    }
  };

  const handleConfirmDeleteRole = async () => {
    if (!deleteRoleTarget) return;
    try {
      await adminDeleteRole(deleteRoleTarget.codigo);
      setRoles((prev) => {
        const next = prev.filter((r) => r.codigo !== deleteRoleTarget.codigo);
        onRolesChanged?.(next);
        return next;
      });
      recordAuditSafely({
        module: 'usuarios',
        entity: 'Rol de acceso',
        recordId: deleteRoleTarget.codigo,
        action: 'ELIMINAR',
        sensitive: true,
        summary: `Eliminado rol personalizado "${deleteRoleTarget.nombre}" (${deleteRoleTarget.codigo})`,
        actorName: currentUserLabel,
      });
      onNotify('Rol eliminado', `Se eliminó el rol "${deleteRoleTarget.nombre}".`, 'info');
      setDeleteRoleTarget(null);
    } catch (err) {
      onNotify(
        'No se pudo eliminar el rol',
        err instanceof Error ? err.message : 'Verifica que no esté asignado a ningún usuario.',
        'error'
      );
    }
  };

  const auditActorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const ev of auditEvents) {
      if (ev.actorName && !map.has(ev.actorName)) {
        map.set(ev.actorName, ev.actorFirstName || ev.actorName);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [auditEvents]);

  const filteredAuditEvents = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditEvents.filter((ev) => {
      if (auditModuleFilter !== 'todos' && ev.module !== auditModuleFilter) return false;
      if (auditActionFilter !== 'todos' && ev.action !== auditActionFilter) return false;
      if (auditUserFilter !== 'todos' && ev.actorName !== auditUserFilter) return false;
      if (auditSensitiveOnly && !ev.sensitive) return false;
      const datePart = ev.createdAt.slice(0, 10);
      if (auditFromDate && datePart < auditFromDate) return false;
      if (auditToDate && datePart > auditToDate) return false;
      if (q) {
        const hay = `${ev.actorName} ${ev.actorFirstName} ${ev.entity} ${ev.summary} ${ev.recordId} ${AUDIT_MODULE_LABELS[ev.module] ?? ev.module}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    auditEvents,
    auditModuleFilter,
    auditActionFilter,
    auditUserFilter,
    auditSensitiveOnly,
    auditFromDate,
    auditToDate,
    auditSearch,
  ]);

  const auditStats = useMemo(() => {
    return {
      total: filteredAuditEvents.length,
      creaciones: filteredAuditEvents.filter((e) => e.action === 'CREAR').length,
      ediciones: filteredAuditEvents.filter((e) => e.action === 'EDITAR').length,
      sensibles: filteredAuditEvents.filter((e) => e.action === 'ELIMINAR' || e.sensitive).length,
    };
  }, [filteredAuditEvents]);

  const handleExportAuditCsv = () => {
    const headers = [
      'Fecha y hora',
      'Usuario',
      'Primer nombre',
      'Módulo',
      'Entidad',
      'ID registro',
      'Acción',
      'Sensible',
      'Detalle',
    ];
    const rows = filteredAuditEvents.map((ev) => [
      formatFullAuditDateTime(ev.createdAt),
      ev.actorName,
      ev.actorFirstName,
      AUDIT_MODULE_LABELS[ev.module] ?? ev.module,
      ev.entity,
      ev.recordId,
      ev.action,
      ev.sensitive ? 'Sí' : 'No',
      ev.summary,
    ]);
    const csv = `\uFEFF${[
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `EAAAM_Auditoria_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const modalRoleDef = findRoleDefinition(modalRoleCode, roles);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Usuarios y Roles
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Autorización de usuarios, asignación de roles (Administrador, Consultor, Operador o personalizados) y permisos de lectura/escritura por módulo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab('usuarios')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'usuarios'
                  ? 'bg-[#0B5CAD] text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Usuarios ({profiles.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('roles')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'roles'
                  ? 'bg-[#0B5CAD] text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Roles ({assignableRoles.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('config')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'config'
                  ? 'bg-[#0B5CAD] text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              Configuración de acceso
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('periodos')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'periodos'
                  ? 'bg-[#0B5CAD] text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Períodos ({periodosCerrados.filter((p) => p.cerrado).length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('respaldo')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'respaldo'
                  ? 'bg-[#0B5CAD] text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <DatabaseBackup className="h-3.5 w-3.5" aria-hidden="true" />
              Respaldo
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('auditoria')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'auditoria'
                  ? 'bg-[#0B5CAD] text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Auditoría
            </button>
          </div>

          {activeTab === 'usuarios' && (
            <button
              type="button"
              onClick={openCreateUserModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#084685]"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Crear usuario
            </button>
          )}

          {activeTab === 'auditoria' && (
            <button
              type="button"
              onClick={handleExportAuditCsv}
              disabled={filteredAuditEvents.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Exportar CSV
            </button>
          )}

          {activeTab !== 'respaldo' && (
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'auditoria') void loadAuditEvents();
                else if (activeTab === 'periodos') void refreshPeriodos();
                else void loadData();
              }}
              disabled={
                activeTab === 'auditoria'
                  ? auditLoading
                  : activeTab === 'periodos'
                    ? periodRefreshing
                    : loading
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  (activeTab === 'auditoria'
                    ? auditLoading
                    : activeTab === 'periodos'
                      ? periodRefreshing
                      : loading)
                    ? 'animate-spin'
                    : ''
                }`}
                aria-hidden="true"
              />
              Actualizar
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          {errorMsg}
        </div>
      )}

      {activeTab === 'usuarios' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard
              compact
              title="Total usuarios"
              value={String(stats.total)}
              meta="Cuentas registradas"
              icon={Users}
            />
            <KpiCard
              compact
              title="En espera de autorización"
              value={String(stats.pendientes)}
              meta="Sin permisos hasta aprobar"
              icon={Clock}
              onClick={() => setStatusFilter('pendiente')}
            />
            <KpiCard
              compact
              title="Usuarios autorizados"
              value={String(stats.activos)}
              meta="Con rol y módulos activos"
              icon={UserCheck}
              onClick={() => setStatusFilter('activo')}
            />
            <KpiCard
              compact
              title="Accesos bloqueados"
              value={String(stats.bloqueados)}
              meta="Sin acceso al sistema"
              icon={ShieldAlert}
              onClick={() => setStatusFilter('bloqueado')}
            />
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['todos', 'pendiente', 'activo', 'bloqueado'] as const).map((st) => {
                const label =
                  st === 'todos'
                    ? `Todos (${stats.total})`
                    : st === 'pendiente'
                      ? `Pendientes (${stats.pendientes})`
                      : st === 'activo'
                        ? `Autorizados (${stats.activos})`
                        : `Bloqueados (${stats.bloqueados})`;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      statusFilter === st
                        ? 'bg-[#0B5CAD] text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por correo, nombre o rol..."
                className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                    <th className="px-4 py-3">Usuario</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Rol asignado</th>
                    <th className="px-4 py-3">Permisos por módulo</th>
                    <th className="px-4 py-3">Registro</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Cargando usuarios...
                      </td>
                    </tr>
                  )}
                  {!loading && filteredProfiles.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No hay usuarios que coincidan con el filtro.
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    filteredProfiles.map((user) => {
                      const isSelf = user.id === currentUserId;
                      const roleDef = findRoleDefinition(user.rol, roles);
                      const isPending = user.estado === 'pendiente' || roleDef.nivelBase === 'pendiente';
                      const isBlocked = user.estado === 'bloqueado';
                      const isSaving = savingUserId === user.id;
                      const accessSummary = countAccessSummary(user, roleDef);

                      return (
                        <tr
                          key={user.id}
                          className={isPending ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'}
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">
                              {user.nombreCompleto || user.username || user.email.split('@')[0]}
                              {isSelf && (
                                <span className="ml-2 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-800">
                                  Tu sesión
                                </span>
                              )}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                              <span>{user.username ? `@${user.username}` : user.email}</span>
                              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0 text-[10px] text-slate-600">
                                {user.authMethod === 'password' ? 'Contraseña' : 'Google'}
                              </span>
                            </div>
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex flex-col gap-1 items-start">
                              <span
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                  isBlocked
                                    ? 'border-red-300 bg-red-50 text-red-800'
                                    : isPending
                                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                                      : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                }`}
                              >
                                {isBlocked ? (
                                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                                ) : isPending ? (
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                )}
                                {ACCOUNT_STATUS_LABELS[user.estado]}
                              </span>
                              {user.debeCambiarPassword && (
                                <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.2 text-[10px] font-medium text-amber-800">
                                  <KeyRound className="h-2.5 w-2.5" aria-hidden="true" />
                                  Clave provisional
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${getRoleBadgeClass(roleDef.nivelBase)}`}
                            >
                              {roleDef.nombre}
                            </span>
                          </td>

                          <td className="px-4 py-3 text-[11px] text-slate-600">
                            {roleDef.nivelBase === 'administrador' && user.estado === 'activo' ? (
                              <span className="font-medium text-indigo-700">
                                Acceso total (todos los módulos)
                              </span>
                            ) : isPending || isBlocked ? (
                              <span className="text-slate-400">Sin acceso</span>
                            ) : (
                              <span>
                                <strong className="text-emerald-700">{accessSummary.escritura}</strong>{' '}
                                escritura ·{' '}
                                <strong className="text-blue-700">{accessSummary.lectura}</strong>{' '}
                                solo lectura
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {new Date(user.creadoEn).toLocaleDateString('es-CU')}
                          </td>

                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {isSelf ? (
                              <span className="text-[11px] text-slate-400">
                                Administrador principal protegido
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => openUserConfigModal(user)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#0B5CAD] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#084685] disabled:opacity-60"
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                  {isPending || isBlocked
                                    ? 'Autorizar y asignar rol'
                                    : 'Configurar rol / módulos'}
                                </button>

                                {!user.username &&
                                  user.authMethod === 'password' &&
                                  !user.email.toLowerCase().endsWith('@usuarios.eaaam.local') && (
                                    <button
                                      type="button"
                                      disabled={sendingReset || isSaving}
                                      onClick={() => void handleAdminSendReset(user.email)}
                                      title="Enviar enlace de recuperación por correo"
                                      aria-label={`Enviar recuperación a ${user.email}`}
                                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-[#EAF3FC] px-2 py-1.5 text-[11px] font-medium text-[#0B4F8A] hover:bg-blue-100 disabled:opacity-60"
                                    >
                                      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span className="hidden xl:inline">Recuperación</span>
                                    </button>
                                  )}

                                {!isBlocked && (
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => void handleBlockUser(user)}
                                    className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-60"
                                  >
                                    Bloquear
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => setDeleteUserTarget(user)}
                                  title="Eliminar perfil"
                                  aria-label={`Eliminar perfil de ${user.email}`}
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-700 disabled:opacity-60"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {activeTab === 'roles' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Catálogo de roles disponibles
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Los roles base son Administrador, Consultor y Operador. Puedes agregar nuevos roles personalizados cuando los necesites.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewRoleModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#084685]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Agregar nuevo rol
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {roles
              .filter((r) => r.codigo !== 'pendiente')
              .map((role) => (
                <div
                  key={role.codigo}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${getRoleBadgeClass(role.nivelBase)}`}
                        >
                          {role.nombre}
                        </span>
                        <span className="ml-2 font-mono text-[11px] text-slate-400">
                          {role.codigo}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {role.esSistema ? (
                          <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Rol base
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleteRoleTarget(role)}
                            aria-label={`Eliminar rol ${role.nombre}`}
                            className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditRoleModal(role)}
                          aria-label={`Editar rol ${role.nombre}`}
                          className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {role.descripcion || BASE_LEVEL_LABELS[role.nivelBase]}
                    </p>
                  </div>

                  <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                    Comportamiento base: <strong className="text-slate-700">{BASE_LEVEL_LABELS[role.nivelBase]}</strong>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {activeTab === 'config' && (
        <div className="max-w-3xl space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Políticas de registro y sesión
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Controla el auto-registro público desde la pantalla de inicio de sesión y el tiempo
                máximo de inactividad antes de cerrar la sesión automáticamente.
              </p>
            </div>

            <div className="mt-5 space-y-5 text-xs">
              <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-[#F4F8FC] p-4">
                <div>
                  <span className="font-semibold text-slate-900">
                    Permitir registro público de nuevos usuarios
                  </span>
                  <p className="mt-1 leading-relaxed text-slate-600">
                    Cuando está activo, la pantalla de inicio de sesión muestra el enlace
                    &ldquo;Regístrate&rdquo;. Todo solicitante debe verificar su correo y queda en
                    estado pendiente hasta que un administrador le asigne rol y permisos.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={authSettings.allowSelfRegistration}
                  onChange={(e) =>
                    setAuthSettings((prev) => ({
                      ...prev,
                      allowSelfRegistration: e.target.checked,
                    }))
                  }
                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                />
              </label>

              <div className="rounded-xl border border-blue-100 bg-[#EAF3FC]/70 p-4 text-[#0B4F8A]">
                <p className="font-semibold">Aprobación administrativa obligatoria</p>
                <p className="mt-1 leading-relaxed text-slate-700">
                  Por seguridad, las nuevas cuentas siempre se crean sin permisos y en espera de
                  aprobación por un administrador.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="session-timeout-select"
                    className="mb-1.5 block font-semibold text-slate-800"
                  >
                    Expiración de sesión por inactividad
                  </label>
                  <select
                    id="session-timeout-select"
                    value={authSettings.sessionTimeoutMinutes}
                    onChange={(e) =>
                      setAuthSettings((prev) => ({
                        ...prev,
                        sessionTimeoutMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD] focus:outline-none"
                  >
                    <option value={15}>15 minutos</option>
                    <option value={30}>30 minutos</option>
                    <option value={60}>1 hora (recomendado)</option>
                    <option value={120}>2 horas</option>
                    <option value={240}>4 horas</option>
                    <option value={480}>8 horas (jornada completa)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="support-contact-input"
                    className="mb-1.5 block font-semibold text-slate-800"
                  >
                    Contacto de soporte (visible en acceso)
                  </label>
                  <input
                    id="support-contact-input"
                    type="text"
                    maxLength={160}
                    value={authSettings.supportContact}
                    onChange={(e) =>
                      setAuthSettings((prev) => ({
                        ...prev,
                        supportContact: e.target.value,
                      }))
                    }
                    placeholder="Ej. Soporte TI · Ext. 102"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <span className="text-[11px] text-slate-500">
                  {authSettings.updatedAt
                    ? `Última actualización: ${new Date(authSettings.updatedAt).toLocaleString('es-CU', { dateStyle: 'medium', timeStyle: 'short' })}`
                    : 'Valores predeterminados activos'}
                </span>
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => void handleSaveAuthSettings()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#084685] disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingConfig ? 'Guardando...' : 'Guardar configuración'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'auditoria' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard
              compact
              title="Total eventos"
              value={String(auditStats.total)}
              meta={auditEvents.length >= 500 ? 'Últimos 500 registros' : 'Bitácora sincronizada'}
              icon={History}
            />
            <KpiCard
              compact
              title="Creaciones"
              value={String(auditStats.creaciones)}
              meta="Nuevos registros"
              icon={Plus}
            />
            <KpiCard
              compact
              title="Ediciones"
              value={String(auditStats.ediciones)}
              meta="Modificaciones registradas"
              icon={Pencil}
            />
            <KpiCard
              compact
              title="Eliminaciones y sensibles"
              value={String(auditStats.sensibles)}
              meta="Cierres, precios, accesos y borrados"
              icon={ShieldAlert}
            />
          </div>

          {auditError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
              {auditError}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
              <div>
                <label className="block text-[10px] font-medium text-slate-500">Módulo</label>
                <select
                  value={auditModuleFilter}
                  onChange={(e) =>
                    setAuditModuleFilter(e.target.value as 'todos' | AuditModuleId)
                  }
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="todos">Todos los módulos</option>
                  {(Object.keys(AUDIT_MODULE_LABELS) as AuditModuleId[]).map((mId) => (
                    <option key={mId} value={mId}>
                      {AUDIT_MODULE_LABELS[mId]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-medium text-slate-500">Acción</label>
                <select
                  value={auditActionFilter}
                  onChange={(e) =>
                    setAuditActionFilter(e.target.value as 'todos' | AuditActionType)
                  }
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="todos">Todas</option>
                  <option value="CREAR">CREAR</option>
                  <option value="EDITAR">EDITAR</option>
                  <option value="ELIMINAR">ELIMINAR</option>
                  <option value="IMPORTAR">IMPORTAR</option>
                  <option value="CERRAR">CERRAR</option>
                  <option value="REABRIR">REABRIR</option>
                  <option value="CONFIG">CONFIG</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-medium text-slate-500">Usuario</label>
                <select
                  value={auditUserFilter}
                  onChange={(e) => setAuditUserFilter(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="todos">Todos</option>
                  {auditActorOptions.map(([fullName, firstName]) => (
                    <option key={fullName} value={fullName}>
                      {firstName} ({fullName})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-medium text-slate-500">Desde</label>
                <input
                  type="date"
                  value={auditFromDate}
                  onChange={(e) => setAuditFromDate(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
              </div>

              <div>
                <label className="block text-[10px] font-medium text-slate-500">Hasta</label>
                <input
                  type="date"
                  value={auditToDate}
                  onChange={(e) => setAuditToDate(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
              </div>

              <div>
                <label className="block text-[10px] font-medium text-slate-500">Búsqueda</label>
                <div className="relative mt-0.5">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Entidad, detalle, ID..."
                    className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-800"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={auditSensitiveOnly}
                  onChange={(e) => setAuditSensitiveOnly(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                />
                <span>Solo acciones sensibles (eliminaciones, precios, cierres y permisos)</span>
              </label>

              {(auditModuleFilter !== 'todos' ||
                auditActionFilter !== 'todos' ||
                auditUserFilter !== 'todos' ||
                auditSensitiveOnly ||
                auditSearch ||
                auditFromDate ||
                auditToDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setAuditModuleFilter('todos');
                    setAuditActionFilter('todos');
                    setAuditUserFilter('todos');
                    setAuditSensitiveOnly(false);
                    setAuditSearch('');
                    setAuditFromDate('');
                    setAuditToDate('');
                  }}
                  className="text-[11px] font-medium text-[#0B5CAD] hover:underline"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2.5 whitespace-nowrap">Fecha y hora</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Usuario</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Módulo</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Entidad</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Acción</th>
                    <th className="px-3 py-2.5">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLoading && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Cargando eventos de auditoría...
                      </td>
                    </tr>
                  )}
                  {!auditLoading && filteredAuditEvents.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No hay eventos de auditoría que coincidan con los filtros seleccionados.
                      </td>
                    </tr>
                  )}
                  {!auditLoading &&
                    filteredAuditEvents.map((ev) => (
                      <tr
                        key={ev.id}
                        onClick={() => setSelectedAuditEvent(ev)}
                        className="cursor-pointer hover:bg-slate-50/80"
                        title="Haz clic para ver el detalle completo del evento"
                      >
                        <td
                          className="px-3 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap"
                          title={formatFullAuditDateTime(ev.createdAt)}
                        >
                          {formatShortAuditDate(ev.createdAt) || '—'}
                        </td>
                        <td
                          className="px-3 py-2.5 font-medium text-slate-800 whitespace-nowrap"
                          title={ev.actorName}
                        >
                          {ev.actorFirstName}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                          {AUDIT_MODULE_LABELS[ev.module] ?? ev.module}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-800 whitespace-nowrap">
                          {ev.entity}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <span
                              className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                AUDIT_ACTION_BADGE_CLASSES[ev.action] ??
                                'border-slate-300 bg-slate-100 text-slate-800'
                              }`}
                            >
                              {ev.action}
                            </span>
                            {ev.sensitive && (
                              <span
                                className="inline-block rounded border border-amber-200 bg-amber-50 px-1 py-0.5 text-[10px] font-semibold text-amber-800"
                                title="Acción sensible"
                              >
                                Sensible
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{ev.summary}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'periodos' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <KpiCard
              compact
              title="Períodos cerrados"
              value={String(periodosCerrados.filter((p) => p.cerrado).length)}
              meta="Con bloqueo contable activo"
              icon={Lock}
            />
            <KpiCard
              compact
              title="Períodos reabiertos"
              value={String(periodosCerrados.filter((p) => !p.cerrado).length)}
              meta="Historial de reaperturas"
              icon={LockOpen}
            />
            <KpiCard
              compact
              title="Período seleccionado"
              value={formatAccountingPeriodLabel(selectedPeriodId)}
              meta={existingSelectedPeriod?.cerrado ? 'Cerrado en Firestore' : 'Abierto para registros'}
              icon={Clock}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Cierre y reapertura de períodos contables
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Al cerrar un mes, las reglas de Firestore y los repositorios impiden crear, editar, mover fechas o eliminar registros en los módulos bloqueados (incluidos administradores hasta reabrir).
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold ${
                  existingSelectedPeriod?.cerrado
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                }`}
              >
                {existingSelectedPeriod?.cerrado ? (
                  <>
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Cerrado ({selectedPeriodId})
                  </>
                ) : (
                  <>
                    <LockOpen className="h-3 w-3" aria-hidden="true" />
                    Abierto ({selectedPeriodId})
                  </>
                )}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Año</label>
                <select
                  value={periodYear}
                  onChange={(e) => setPeriodYear(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                >
                  {periodYearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Mes</label>
                <select
                  value={periodMonth}
                  onChange={(e) => setPeriodMonth(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  {[
                    'Enero',
                    'Febrero',
                    'Marzo',
                    'Abril',
                    'Mayo',
                    'Junio',
                    'Julio',
                    'Agosto',
                    'Septiembre',
                    'Octubre',
                    'Noviembre',
                    'Diciembre',
                  ].map((label, idx) => (
                    <option key={idx + 1} value={idx + 1}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Motivo / referencia del cierre o reapertura
                </label>
                <input
                  type="text"
                  value={periodMotivo}
                  onChange={(e) => setPeriodMotivo(e.target.value)}
                  maxLength={300}
                  placeholder="Ej. Cierre contable mensual conciliado"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Módulos alcanzados por el candado
                </span>
                <button
                  type="button"
                  onClick={() => setPeriodModulos([...PERIODO_MODULOS_ALL])}
                  disabled={Boolean(existingSelectedPeriod?.cerrado)}
                  className="text-[11px] font-medium text-[#0B5CAD] hover:underline disabled:opacity-50"
                >
                  Seleccionar los 4 módulos
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {PERIODO_MODULOS_ALL.map((modId) => {
                  const activeList = existingSelectedPeriod?.cerrado
                    ? existingSelectedPeriod.modulosBloqueados
                    : periodModulos;
                  const checked = activeList.includes(modId);
                  return (
                    <label
                      key={modId}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                        checked
                          ? 'border-[#0B5CAD]/40 bg-blue-50/70 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-600'
                      } ${existingSelectedPeriod?.cerrado ? 'opacity-75 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={Boolean(existingSelectedPeriod?.cerrado)}
                        onChange={() => handleTogglePeriodModule(modId)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                      />
                      <span className="font-medium">{PERIODO_MODULO_LABELS[modId]}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {existingSelectedPeriod?.cerrado ? (
                <button
                  type="button"
                  disabled={savingPeriod}
                  onClick={() => void handleApplyPeriodAction(false, existingSelectedPeriod)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-purple-300 bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-60"
                >
                  <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingPeriod
                    ? 'Procesando...'
                    : `Reabrir ${formatAccountingPeriodLabel(selectedPeriodId)}`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={savingPeriod || periodModulos.length === 0}
                  onClick={() => void handleApplyPeriodAction(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingPeriod
                    ? 'Cerrando período...'
                    : `Cerrar período ${formatAccountingPeriodLabel(selectedPeriodId)}`}
                </button>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
              <h3 className="text-xs font-semibold text-slate-800">
                Registro de períodos cerrados y reabiertos ({periodosCerrados.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2.5 whitespace-nowrap">Período</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Estado</th>
                    <th className="px-3 py-2.5">Módulos bloqueados</th>
                    <th className="px-3 py-2.5">Motivo</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Última acción</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {periodosCerrados.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No hay períodos cerrados registrados todavía. Todos los meses operativos están abiertos.
                      </td>
                    </tr>
                  )}
                  {periodosCerrados.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {formatAccountingPeriodLabel(p.id)}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">{p.id}</div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {p.cerrado ? (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Cerrado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <LockOpen className="h-3 w-3" aria-hidden="true" />
                            Reabierto
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {p.modulosBloqueados.map((m) => PERIODO_MODULO_LABELS[m]).join(' · ')}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{p.motivo || '—'}</td>
                      <td className="px-3 py-2.5 text-[11px] text-slate-600 whitespace-nowrap">
                        <div className="font-medium text-slate-800">
                          {p.cerrado ? p.cerradoPor || p.updatedBy : p.reabiertoPor || p.updatedBy}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {formatFullAuditDateTime(p.cerrado ? p.cerradoEn || p.updatedAt : p.reabiertoEn || p.updatedAt)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {p.cerrado ? (
                          <button
                            type="button"
                            disabled={savingPeriod}
                            onClick={() => void handleApplyPeriodAction(false, p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-semibold text-purple-800 hover:bg-purple-100 disabled:opacity-50"
                          >
                            <LockOpen className="h-3 w-3" aria-hidden="true" />
                            Reabrir
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={savingPeriod}
                            onClick={() => void handleApplyPeriodAction(true, p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                          >
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Volver a cerrar
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'respaldo' && (
        <BackupRestorePanel
          currentUserLabel={currentUserLabel}
          onRestoreCompleted={reloadAll}
          onNotify={onNotify}
        />
      )}

      {/* Modal: Configurar Rol y Permisos por Módulo de un Usuario */}
      <Modal
        open={Boolean(editingUser)}
        title={`Autorizar y asignar permisos · ${editingUser?.email ?? ''}`}
        subtitle="Define el rol y el alcance exacto (Sin acceso, Solo lectura o Lectura y escritura) por cada módulo."
        onClose={() => setEditingUser(null)}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingUserId === editingUser?.id}
              onClick={() => void handleSaveUserModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685] disabled:opacity-60"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Guardar autorización
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Rol a asignar</label>
              <select
                value={modalRoleCode}
                onChange={(e) => handleModalRoleChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {assignableRoles.map((r) => (
                  <option key={r.codigo} value={r.codigo}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700">Estado de acceso</label>
              <select
                value={modalStatus}
                onChange={(e) => setModalStatus(e.target.value as UserAccountStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="activo">Autorizado (Activo)</option>
                <option value="pendiente">En espera de autorización</option>
                <option value="bloqueado">Bloqueado</option>
              </select>
            </div>
          </div>

          {modalRoleDef.nivelBase === 'administrador' ? (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-900">
              El rol <strong>{modalRoleDef.nombre}</strong> otorga acceso total de lectura y escritura en todos los módulos y administración de usuarios/roles.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-800">
                  Permisos por módulo ({modalRoleDef.nivelBase === 'consultor' ? 'Solo lectura en autorizados' : 'Lectura / Escritura configurable'})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const allRead: ModulePermissionsMap = {};
                      CONFIGURABLE_MODULES.forEach((m) => {
                        allRead[m.id] = 'lectura';
                      });
                      setModalPermissions(allRead);
                    }}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Todos solo lectura
                  </button>
                  {modalRoleDef.nivelBase === 'operador' && (
                    <button
                      type="button"
                      onClick={() => setModalPermissions(buildRoleDefaultPermissions(modalRoleDef))}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Restaurar base del rol
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setModalPermissions({})}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Quitar todos
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
                {CONFIGURABLE_MODULES.map((mod) => {
                  const currentLevel: ModuleAccessLevel = modalPermissions[mod.id] ?? 'ninguno';
                  const allowWrite = modalRoleDef.nivelBase !== 'consultor' && mod.supportsWrite;

                  return (
                    <div
                      key={mod.id}
                      className="flex flex-col gap-2 bg-white px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-medium text-slate-900">{mod.label}</p>
                        {mod.note && <p className="text-[11px] text-slate-500">{mod.note}</p>}
                      </div>

                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                        <button
                          type="button"
                          onClick={() => handleSetModalModulePerm(mod.id, 'ninguno')}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            currentLevel === 'ninguno'
                              ? 'bg-slate-700 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Sin acceso
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetModalModulePerm(mod.id, 'lectura')}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            currentLevel === 'lectura'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Solo lectura
                        </button>
                        {allowWrite && (
                          <button
                            type="button"
                            onClick={() => handleSetModalModulePerm(mod.id, 'escritura')}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              currentLevel === 'escritura'
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Escritura
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-slate-700">Observaciones internas</label>
            <input
              type="text"
              value={modalObservations}
              onChange={(e) => setModalObservations(e.target.value)}
              placeholder="Ej. Especialista autorizado para registrar combustible y distribuciones"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={modalMustChangePassword}
                onChange={(e) => setModalMustChangePassword(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
              />
              <div>
                <span className="text-xs font-semibold text-slate-800">
                  Exigir cambio obligatorio de contraseña en el próximo inicio
                </span>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Al iniciar sesión, el sistema obligará al usuario a establecer una nueva contraseña personal confidencial en Firebase.
                </p>
              </div>
            </label>
          </div>
        </div>
      </Modal>

      {/* Modal: Agregar o Editar Rol */}
      <Modal
        open={roleModalOpen}
        title={roleIsNew ? 'Agregar nuevo rol' : `Editar rol · ${roleNombre}`}
        subtitle="Define el comportamiento base y los permisos predeterminados por módulo."
        onClose={() => setRoleModalOpen(false)}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRoleModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={roleSaving}
              onClick={() => void handleSaveRoleModal()}
              className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685] disabled:opacity-60"
            >
              {roleSaving ? 'Guardando...' : 'Guardar rol'}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Nombre del rol</label>
              <input
                type="text"
                value={roleNombre}
                onChange={(e) => setRoleNombre(e.target.value)}
                placeholder="Ej. Supervisor de Energía"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700">Código interno</label>
              <input
                type="text"
                disabled={!roleIsNew}
                value={roleCodigo}
                onChange={(e) => setRoleCodigo(e.target.value)}
                placeholder="Se genera automático si queda vacío"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Comportamiento base</label>
              <select
                disabled={!roleIsNew && findRoleDefinition(roleCodigo, roles).esSistema}
                value={roleNivelBase}
                onChange={(e) =>
                  setRoleNivelBase(e.target.value as Exclude<RoleBaseLevel, 'pendiente'>)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
              >
                <option value="operador">Operador (lectura/escritura por módulo)</option>
                <option value="consultor">Consultor (solo lectura)</option>
                <option value="administrador">Administrador (acceso total)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700">Descripción</label>
              <input
                type="text"
                value={roleDescripcion}
                onChange={(e) => setRoleDescripcion(e.target.value)}
                placeholder="Alcance del rol en la empresa"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {roleNivelBase !== 'administrador' && (
            <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
              {CONFIGURABLE_MODULES.map((mod) => {
                const lvl = roleDefaultPerms[mod.id] ?? 'ninguno';
                const allowWrite = roleNivelBase === 'operador' && mod.supportsWrite;
                return (
                  <div
                    key={mod.id}
                    className="flex flex-col gap-2 bg-white px-3.5 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="font-medium text-slate-800">{mod.label}</span>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setRoleDefaultPerms((prev) => ({ ...prev, [mod.id]: 'ninguno' }))
                        }
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                          lvl === 'ninguno' ? 'bg-slate-700 text-white' : 'text-slate-600'
                        }`}
                      >
                        Sin acceso
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRoleDefaultPerms((prev) => ({ ...prev, [mod.id]: 'lectura' }))
                        }
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                          lvl === 'lectura' ? 'bg-blue-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        Solo lectura
                      </button>
                      {allowWrite && (
                        <button
                          type="button"
                          onClick={() =>
                            setRoleDefaultPerms((prev) => ({ ...prev, [mod.id]: 'escritura' }))
                          }
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                            lvl === 'escritura' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                          }`}
                        >
                          Escritura
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteUserTarget)}
        title="Eliminar perfil de acceso"
        onClose={() => setDeleteUserTarget(null)}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs text-slate-700">
          <p>
            ¿Confirmas que deseas eliminar el perfil de{' '}
            <span className="font-semibold text-slate-900">{deleteUserTarget?.email}</span>? Perderá
            todo acceso inmediato a los módulos y se limpiará su presencia activa.
          </p>
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
            <strong>Nota de arquitectura (Starter Tier):</strong> El perfil en Firestore se elimina
            al instante, pero la credencial de Firebase Authentication permanece registrada. Si el
            usuario usa Google y vuelve a entrar, creará una solicitud nueva en estado{' '}
            <em>Pendiente</em>. Para impedir permanentemente un reingreso, usa{' '}
            <strong>Bloquear</strong> en lugar de eliminar, o borra el usuario en{' '}
            <strong>Firebase Console → Authentication</strong>.
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteUserTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmDeleteUser()}
              className="rounded-lg bg-red-600 px-3.5 py-2 font-semibold text-white hover:bg-red-700"
            >
              Eliminar perfil
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteRoleTarget)}
        title="Eliminar rol personalizado"
        onClose={() => setDeleteRoleTarget(null)}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs text-slate-700">
          <p>
            ¿Confirmas eliminar el rol{' '}
            <span className="font-semibold text-slate-900">{deleteRoleTarget?.nombre}</span>? Solo
            es posible si no tiene usuarios asignados.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteRoleTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmDeleteRole()}
              className="rounded-lg bg-red-600 px-3.5 py-2 font-semibold text-white hover:bg-red-700"
            >
              Eliminar rol
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Crear usuario con usuario y contraseña */}
      <Modal
        open={createUserModalOpen}
        title="Crear usuario con contraseña"
        subtitle="Genera credenciales locales en Firebase Auth sin afectar el acceso con Google ni cerrar tu sesión actual."
        onClose={() => {
          if (!creatingUser) setCreateUserModalOpen(false);
        }}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={creatingUser}
              onClick={() => setCreateUserModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={creatingUser}
              onClick={() => void handleSaveNewPasswordUser()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685] disabled:opacity-60"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              {creatingUser ? 'Creando usuario...' : 'Crear y autorizar usuario'}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          {createUserError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900 space-y-2.5">
              <p className="leading-relaxed">{createUserError}</p>
              {createIdentifier.includes('@') && (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={sendingReset}
                    onClick={async () => {
                      setSendingReset(true);
                      try {
                        const targetEmail = await adminSendPasswordResetEmail(createIdentifier);
                        onNotify(
                          'Enlace enviado',
                          `Se envió el correo para restablecer la contraseña a ${targetEmail}.`,
                          'success'
                        );
                      } catch (err) {
                        onNotify(
                          'No se pudo enviar el correo',
                          err instanceof Error ? err.message : 'Error al enviar enlace.',
                          'error'
                        );
                      } finally {
                        setSendingReset(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 shadow-xs hover:bg-red-100 disabled:opacity-60"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    {sendingReset
                      ? 'Enviando enlace...'
                      : `Enviar correo para restablecer contraseña a ${createIdentifier}`}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-user-id" className="mb-1 block font-medium text-slate-700">
                Usuario o correo <span className="text-red-600">*</span>
              </label>
              <input
                id="new-user-id"
                type="text"
                disabled={creatingUser}
                value={createIdentifier}
                onChange={(e) => setCreateIdentifier(e.target.value)}
                placeholder="Ej. jperez o jperez@eaaam.cu"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <p className="mt-1 text-[10px] text-slate-500">
                Si escribes un usuario sin @, el usuario podrá entrar escribiendo solo ese nombre (ej. jperez).
              </p>
            </div>

            <div>
              <label htmlFor="new-user-name" className="mb-1 block font-medium text-slate-700">
                Nombre completo <span className="text-red-600">*</span>
              </label>
              <input
                id="new-user-name"
                type="text"
                disabled={creatingUser}
                value={createFullName}
                onChange={(e) => setCreateFullName(e.target.value)}
                placeholder="Ej. Juan Pérez"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="new-user-pass" className="mb-1 block font-medium text-slate-700">
                Contraseña inicial <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="new-user-pass"
                  type={createShowPassword ? 'text' : 'password'}
                  disabled={creatingUser}
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres`}
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setCreateShowPassword((prev) => !prev)}
                  aria-label={createShowPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {createShowPassword ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="new-user-role" className="mb-1 block font-medium text-slate-700">
                Rol a asignar
              </label>
              <select
                id="new-user-role"
                disabled={creatingUser}
                value={createRoleCode}
                onChange={(e) => handleCreateUserRoleChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {assignableRoles.map((r) => (
                  <option key={r.codigo} value={r.codigo}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="new-user-status" className="mb-1 block font-medium text-slate-700">
                Estado inicial
              </label>
              <select
                id="new-user-status"
                disabled={creatingUser}
                value={createStatus}
                onChange={(e) => setCreateStatus(e.target.value as UserAccountStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="activo">Autorizado (Activo)</option>
                <option value="bloqueado">Bloqueado</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900">
            <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              <strong>Cambio obligatorio:</strong> El sistema obligará al usuario a cambiar esta contraseña provisional en su primer inicio de sesión para definir su propia clave confidencial en Firebase.
            </span>
          </div>

          {findRoleDefinition(createRoleCode, roles).nivelBase === 'administrador' ? (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-900">
              El rol <strong>{findRoleDefinition(createRoleCode, roles).nombre}</strong> otorga acceso total de lectura y escritura en todos los módulos y administración de usuarios/roles.
            </div>
          ) : (
            <div className="space-y-2">
              <p className="font-semibold text-slate-800">
                Permisos por módulo ({findRoleDefinition(createRoleCode, roles).nivelBase === 'consultor' ? 'Solo lectura en autorizados' : 'Lectura / Escritura configurable'})
              </p>
              <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
                {CONFIGURABLE_MODULES.map((mod) => {
                  const roleDef = findRoleDefinition(createRoleCode, roles);
                  const currentLevel: ModuleAccessLevel = createPermissions[mod.id] ?? 'ninguno';
                  const allowWrite = roleDef.nivelBase !== 'consultor' && mod.supportsWrite;
                  return (
                    <div
                      key={mod.id}
                      className="flex flex-col gap-2 bg-white px-3.5 py-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span className="font-medium text-slate-900">{mod.label}</span>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCreatePermissions((prev) => ({ ...prev, [mod.id]: 'ninguno' }))
                          }
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                            currentLevel === 'ninguno'
                              ? 'bg-slate-700 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Sin acceso
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCreatePermissions((prev) => ({ ...prev, [mod.id]: 'lectura' }))
                          }
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                            currentLevel === 'lectura'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Solo lectura
                        </button>
                        {allowWrite && (
                          <button
                            type="button"
                            onClick={() =>
                              setCreatePermissions((prev) => ({ ...prev, [mod.id]: 'escritura' }))
                            }
                            className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                              currentLevel === 'escritura'
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Escritura
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="new-user-obs" className="mb-1 block font-medium text-slate-700">
              Observaciones internas
            </label>
            <input
              id="new-user-obs"
              type="text"
              disabled={creatingUser}
              value={createObservations}
              onChange={(e) => setCreateObservations(e.target.value)}
              placeholder="Ej. Operador de turno en planta Matienzo"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </Modal>

      {/* Modal: Detalle de evento de auditoría */}
      <Modal
        open={Boolean(selectedAuditEvent)}
        title="Detalle de evento de auditoría"
        subtitle={
          selectedAuditEvent
            ? `${AUDIT_MODULE_LABELS[selectedAuditEvent.module] ?? selectedAuditEvent.module} · ${selectedAuditEvent.entity}`
            : undefined
        }
        onClose={() => setSelectedAuditEvent(null)}
        maxWidthClass="max-w-lg"
        footer={
          <button
            type="button"
            onClick={() => setSelectedAuditEvent(null)}
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
          >
            Cerrar
          </button>
        }
      >
        {selectedAuditEvent && (
          <div className="space-y-3 text-xs text-slate-700">
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-slate-400">Usuario</p>
                <p className="font-semibold text-slate-900">
                  {selectedAuditEvent.actorFirstName} ({selectedAuditEvent.actorName})
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wide text-slate-400">Fecha y hora</p>
                <p className="font-mono text-slate-900">
                  {formatFullAuditDateTime(selectedAuditEvent.createdAt)}
                </p>
                <p className="font-mono text-[10px] text-slate-500">
                  {selectedAuditEvent.createdAt}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wide text-slate-400">Acción</p>
                <span
                  className={`mt-0.5 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                    AUDIT_ACTION_BADGE_CLASSES[selectedAuditEvent.action] ??
                    'border-slate-300 bg-slate-100 text-slate-800'
                  }`}
                >
                  {selectedAuditEvent.action}
                </span>
                {selectedAuditEvent.sensitive && (
                  <span className="ml-1.5 inline-block rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    Acción sensible
                  </span>
                )}
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wide text-slate-400">ID de registro</p>
                <p className="break-all font-mono text-[11px] text-slate-800">
                  {selectedAuditEvent.recordId || '—'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[10px] uppercase tracking-wide text-slate-400">UID del actor</p>
                <p className="break-all font-mono text-[11px] text-slate-600">
                  {selectedAuditEvent.actorUid}
                </p>
              </div>
            </div>

            <div>
              <p className="mb-1 text-[11px] font-semibold text-slate-700">Resumen del cambio</p>
              <p className="rounded-lg border border-slate-200 bg-white p-3 text-slate-900">
                {selectedAuditEvent.summary}
              </p>
            </div>

            {selectedAuditEvent.metadata && (
              <div>
                <p className="mb-1 text-[11px] font-semibold text-slate-700">Metadatos</p>
                <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                  {(() => {
                    try {
                      return JSON.stringify(JSON.parse(selectedAuditEvent.metadata), null, 2);
                    } catch {
                      return selectedAuditEvent.metadata;
                    }
                  })()}
                </pre>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
