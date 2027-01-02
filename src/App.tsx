import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Eye, Loader2, ShieldAlert } from 'lucide-react';
import { FloatingAlertButton } from './components/layout/FloatingAlertButton';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { ConcurrentEditorModal } from './components/ui/ConcurrentEditorModal';
import { Modal } from './components/ui/Modal';
import { ToastContainer, type ToastItem, type ToastVariant } from './components/ui/ToastContainer';
import { getDefaultSubmodule, NAVIGATION_MODULES } from './config/navigation';
import { AppDataProvider } from './context/AppDataContext';
import { useSessionTimeout } from './hooks/useSessionTimeout';
import { AguaView } from './modules/agua/AguaView';
import { EmailVerificationScreen } from './modules/auth/EmailVerificationScreen';
import { ForcePasswordChangeModal } from './modules/auth/ForcePasswordChangeModal';
import { LoginScreen } from './modules/auth/LoginScreen';
import { PendingAuthorizationScreen } from './modules/auth/PendingAuthorizationScreen';
import { UserProfileModal } from './modules/auth/UserProfileModal';
import { CombustibleView } from './modules/combustible/CombustibleView';
import { DashboardView } from './modules/dashboard/DashboardView';
import { DistribucionesView } from './modules/distribuciones/DistribucionesView';
import { ElectricidadView } from './modules/electricidad/ElectricidadView';
import { GeneralesView } from './modules/generales/GeneralesView';
import { GrupoElectrogenoView } from './modules/grupoElectrogeno/GrupoElectrogenoView';
import { OperacionesView } from './modules/operaciones/OperacionesView';
import { ReportesView } from './modules/reportes/ReportesView';
import { TransporteView } from './modules/transporte/TransporteView';
import { UsuariosView } from './modules/usuarios/UsuariosView';
import {
  clearAuthClientCache,
  ensureCurrentUserProfile,
  fetchAuthPublicSettings,
  subscribeCurrentUserProfileAndRoles,
} from './services/authProfileRepository';
import { verifySessionWithServer } from './services/authSecurityClient';
import {
  BACKEND_STATUS,
  auth,
  formatReadableFirebaseError,
  testConnection,
} from './services/firebaseClient';
import {
  PRESENCE_HEARTBEAT_MS,
  clearUserPresence,
  isPresenceFresh,
  publishUserPresence,
  subscribeUsersPresence,
  type UserPresenceRecord,
} from './services/presenceRepository';
import {
  CONFIGURABLE_MODULES,
  DEFAULT_AUTH_PUBLIC_SETTINGS,
  canWriteModule,
  findRoleDefinition,
  getAllowedModules,
  getEffectiveModuleAccess,
  isProfileAdmin,
  isUserAuthorized,
  type AuthPublicSettings,
  type RoleDefinitionRecord,
  type UserProfileRecord,
} from './types/auth';
import type { AppRoute, ModuleId, SubmoduleId, UserSessionInfo } from './types/navigation';

function parseHashRoute(): AppRoute {
  const raw = window.location.hash.replace(/^#/, '').trim();
  if (!raw) return { moduleId: 'dashboard', submoduleId: null };

  const [modPart, subPart] = raw.split('/');
  if (modPart === 'reportes' && subPart === 'distribuciones') {
    return { moduleId: 'distribuciones', submoduleId: 'dist_diaria' };
  }
  if (modPart === 'operaciones') {
    return { moduleId: 'agua', submoduleId: 'operaciones' };
  }

  const matchedMod = NAVIGATION_MODULES.find((m) => m.id === modPart);
  if (!matchedMod) return { moduleId: 'dashboard', submoduleId: null };

  const matchedSub =
    subPart && matchedMod.submodules.some((s) => s.id === subPart)
      ? (subPart as SubmoduleId)
      : getDefaultSubmodule(matchedMod.id);

  return { moduleId: matchedMod.id, submoduleId: matchedSub };
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [systemInfoOpen, setSystemInfoOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [authSettings, setAuthSettings] = useState<AuthPublicSettings>(DEFAULT_AUTH_PUBLIC_SETTINGS);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [rolesList, setRolesList] = useState<RoleDefinitionRecord[]>([]);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [verifiedUid, setVerifiedUid] = useState<string | null>(null);
  const [rawPresence, setRawPresence] = useState<UserPresenceRecord[]>([]);
  const [presenceNowMs, setPresenceNowMs] = useState<number>(() => Date.now());
  const [dismissedConflictKey, setDismissedConflictKey] = useState<string | null>(null);
  const [routeEntry, setRouteEntry] = useState<{
    sessionRouteKey: string;
    enteredAtIso: string;
    enteredAtMs: number;
    priorWriterIdsOnEntry: string[];
  }>(() => {
    const nowMs = Date.now();
    return {
      sessionRouteKey: '',
      enteredAtIso: new Date(nowMs).toISOString(),
      enteredAtMs: nowMs,
      priorWriterIdsOnEntry: [],
    };
  });

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (title: string, message: string, variant: ToastVariant = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, message, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const navigate = useCallback((moduleId: ModuleId, submoduleId: SubmoduleId | null) => {
    const resolvedSub = submoduleId ?? getDefaultSubmodule(moduleId);
    setRoute({ moduleId, submoduleId: resolvedSub });
    window.location.hash = resolvedSub ? `${moduleId}/${resolvedSub}` : moduleId;
  }, []);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    let active = true;
    void fetchAuthPublicSettings().then((next) => {
      if (active) setAuthSettings(next);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setAuthUser(nextUser);
      setAuthLoading(false);
      if (nextUser) {
        setSessionExpiredNotice(false);
        void testConnection();
        void verifySessionWithServer(nextUser).then((status) => {
          if (!status.valid) {
            void signOut(auth);
            setSessionExpiredNotice(true);
            notify(
              'Sesión no válida',
              'Tu sesión expiró o fue revocada. Inicia sesión nuevamente.',
              'warning'
            );
          }
        });
      }
    });
    return unsubscribe;
  }, [notify]);

  const verifyUserProfile = useCallback(async () => {
    if (!authUser) {
      setUserProfile(null);
      setRolesList([]);
      setProfileError(null);
      setVerifiedUid(null);
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    setProfileError(null);

    try {
      const { profile, roles } = await ensureCurrentUserProfile(authUser);
      setUserProfile(profile);
      setRolesList(roles);
      setVerifiedUid(authUser.uid);
    } catch (err) {
      setUserProfile(null);
      setVerifiedUid(null);
      setProfileError(
        formatReadableFirebaseError(err, 'No se pudo verificar el rol y autorización del usuario.')
      );
    } finally {
      setProfileLoading(false);
    }
  }, [authUser]);

  useEffect(() => {
    void verifyUserProfile();
  }, [verifyUserProfile]);

  useEffect(() => {
    if (!authUser || verifiedUid !== authUser.uid) return;
    return subscribeCurrentUserProfileAndRoles(
      authUser.uid,
      (nextProfile) => {
        if (nextProfile) {
          setUserProfile(nextProfile);
          setProfileError(null);
        } else {
          // Si el administrador eliminó el perfil mientras la sesión seguía abierta,
          // revocar el acceso en la interfaz de forma inmediata.
          setUserProfile(null);
          setRolesList([]);
          setVerifiedUid(null);
          setProfileError(
            'Tu perfil fue eliminado o revocado por el administrador. Inicia sesión nuevamente o solicita autorización.'
          );
        }
      },
      (nextRoles) => {
        setRolesList(nextRoles);
      },
      (err) => {
        setProfileError(
          formatReadableFirebaseError(
            err,
            'No se pudo mantener verificada la autorización de tu sesión. Revisa tu conexión o vuelve a iniciar sesión.'
          )
        );
      }
    );
  }, [authUser, verifiedUid]);

  const handleSignOut = useCallback(
    async (options?: { expired?: boolean }) => {
      if (authUser?.uid) {
        await clearUserPresence(authUser.uid);
      }
      clearAuthClientCache();
      await signOut(auth);
      setAuthUser(null);
      setUserProfile(null);
      setRolesList([]);
      setProfileError(null);
      setVerifiedUid(null);
      setProfileOpen(false);
      setRawPresence([]);
      if (options?.expired) {
        setSessionExpiredNotice(true);
        notify(
          'Sesión expirada',
          'Tu sesión se cerró automáticamente por inactividad.',
          'warning'
        );
      } else {
        notify('Sesión cerrada', 'Has salido del entorno autenticado.', 'info');
      }
    },
    [authUser?.uid, notify]
  );

  const sessionTimeout = useSessionTimeout({
    user: authUser,
    timeoutMinutes: authSettings.sessionTimeoutMinutes,
    onTimeout: () => {
      void handleSignOut({ expired: true });
    },
  });

  const isPasswordProvider = useMemo(() => {
    if (userProfile?.authMethod === 'password') return true;
    return Boolean(authUser?.providerData.some((p) => p.providerId === 'password'));
  }, [authUser, userProfile?.authMethod]);

  const isInternalUsernameAccount = Boolean(
    authUser?.email?.toLowerCase().endsWith('@usuarios.eaaam.local')
  );

  const handleCheckEmailVerified = useCallback(async () => {
    if (!authUser) return;
    try {
      await authUser.reload();
      await authUser.getIdToken(true);
      if (!authUser.emailVerified) {
        notify(
          'Correo aún sin verificar',
          'Abre el enlace enviado a tu correo antes de continuar.',
          'warning'
        );
        return;
      }
      await verifyUserProfile();
      notify(
        'Correo verificado',
        'Tu solicitud quedó registrada y en espera de aprobación.',
        'success'
      );
    } catch (err) {
      notify(
        'No se pudo comprobar',
        formatReadableFirebaseError(err, 'Inténtalo nuevamente en unos segundos.'),
        'error'
      );
    }
  }, [authUser, notify, verifyUserProfile]);

  const activeRoleDef = useMemo(
    () => findRoleDefinition(userProfile?.rol ?? 'pendiente', rolesList),
    [rolesList, userProfile?.rol]
  );

  const userSessionInfo: UserSessionInfo = useMemo(() => {
    const rawEmail = userProfile?.email || authUser?.email || 'usuario@eaaam.cu';
    const email = userProfile?.username ? `@${userProfile.username}` : rawEmail;
    const metaName = userProfile?.nombreCompleto || authUser?.displayName?.trim() || '';
    const roleLabel = userProfile ? activeRoleDef.nombre : 'Verificando rol';
    return {
      email,
      displayName: metaName || userProfile?.username || rawEmail.split('@')[0] || 'Usuario EAAAM',
      roleLabel,
      authMode: 'firebase_auth',
    };
  }, [activeRoleDef.nombre, authUser, userProfile]);

  const allowedModuleIds = useMemo<ModuleId[]>(() => {
    if (!userProfile) return [];
    return getAllowedModules(userProfile, rolesList);
  }, [rolesList, userProfile]);

  const effectiveRoute = useMemo<AppRoute>(() => {
    if (allowedModuleIds.includes(route.moduleId)) {
      if (
        route.moduleId === 'agua' &&
        route.submoduleId === 'operaciones' &&
        !allowedModuleIds.includes('operaciones')
      ) {
        return { moduleId: 'agua', submoduleId: 'agua_control' };
      }
      return route;
    }
    const fallback = allowedModuleIds[0] ?? 'dashboard';
    return { moduleId: fallback, submoduleId: getDefaultSubmodule(fallback) };
  }, [allowedModuleIds, route]);

  const permissionModuleId = useMemo<ModuleId>(
    () =>
      effectiveRoute.moduleId === 'agua' && effectiveRoute.submoduleId === 'operaciones'
        ? 'operaciones'
        : effectiveRoute.moduleId,
    [effectiveRoute.moduleId, effectiveRoute.submoduleId]
  );

  const isCurrentModuleReadOnly = useMemo(() => {
    if (!userProfile) return false;
    const modMeta = CONFIGURABLE_MODULES.find((m) => m.id === permissionModuleId);
    if (!modMeta?.supportsWrite) return false;
    return getEffectiveModuleAccess(userProfile, rolesList, permissionModuleId) === 'lectura';
  }, [permissionModuleId, rolesList, userProfile]);

  const canUserEnterWorkspace = Boolean(
    authUser &&
      userProfile &&
      !userProfile.debeCambiarPassword &&
      isUserAuthorized(userProfile, rolesList)
  );

  const currentModuleSupportsWrite = useMemo(() => {
    const modMeta = CONFIGURABLE_MODULES.find((m) => m.id === permissionModuleId);
    return modMeta ? modMeta.supportsWrite : permissionModuleId === 'usuarios';
  }, [permissionModuleId]);

  const currentModuleCanWrite = useMemo(() => {
    if (!canUserEnterWorkspace || !userProfile || !currentModuleSupportsWrite) return false;
    return canWriteModule(userProfile, rolesList, permissionModuleId);
  }, [canUserEnterWorkspace, currentModuleSupportsWrite, permissionModuleId, rolesList, userProfile]);

  useEffect(() => {
    if (!canUserEnterWorkspace) {
      setRawPresence([]);
      return;
    }
    const unsub = subscribeUsersPresence((records) => {
      setRawPresence(records);
    });
    const timer = window.setInterval(() => {
      setPresenceNowMs(Date.now());
    }, 30_000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [canUserEnterWorkspace]);

  const activeWriters = useMemo<UserPresenceRecord[]>(() => {
    if (!authUser) return [];
    return rawPresence.filter(
      (p) =>
        p.id !== authUser.uid &&
        p.active &&
        p.canWrite &&
        isPresenceFresh(p.lastSeenAt, presenceNowMs)
    );
  }, [authUser, presenceNowMs, rawPresence]);

  const activeWritersRef = useRef<UserPresenceRecord[]>([]);
  activeWritersRef.current = activeWriters;

  const currentRouteKey = `${effectiveRoute.moduleId}::${effectiveRoute.submoduleId ?? ''}`;
  const activeSessionRouteKey = canUserEnterWorkspace && authUser ? `${authUser.uid}::${currentRouteKey}` : '';

  useEffect(() => {
    if (!activeSessionRouteKey) return;

    if (routeEntry.sessionRouteKey !== activeSessionRouteKey) {
      const nowMs = Date.now();
      const alreadyHereIds = activeWritersRef.current
        .filter(
          (w) =>
            w.moduleId === effectiveRoute.moduleId &&
            (w.submoduleId ?? null) === (effectiveRoute.submoduleId ?? null)
        )
        .map((w) => w.id);
      setRouteEntry({
        sessionRouteKey: activeSessionRouteKey,
        enteredAtIso: new Date(nowMs).toISOString(),
        enteredAtMs: nowMs,
        priorWriterIdsOnEntry: alreadyHereIds,
      });
      setDismissedConflictKey(null);
      return;
    }

    if (!authUser) return;

    const sendHeartbeat = () => {
      const nowIso = new Date().toISOString();
      void publishUserPresence({
        id: authUser.uid,
        displayName: userSessionInfo.displayName,
        roleLabel: userSessionInfo.roleLabel,
        moduleId: effectiveRoute.moduleId,
        submoduleId: effectiveRoute.submoduleId,
        canWrite: currentModuleCanWrite,
        active: true,
        enteredMenuAt: routeEntry.enteredAtIso,
        lastSeenAt: nowIso,
      });
    };

    sendHeartbeat();

    const intervalId = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    }, PRESENCE_HEARTBEAT_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    };

    const handlePageHide = () => {
      void clearUserPresence(authUser.uid);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [
    activeSessionRouteKey,
    authUser,
    currentModuleCanWrite,
    effectiveRoute.moduleId,
    effectiveRoute.submoduleId,
    routeEntry.enteredAtIso,
    routeEntry.sessionRouteKey,
    userSessionInfo.displayName,
    userSessionInfo.roleLabel,
  ]);

  const priorWritersInCurrentMenu = useMemo<UserPresenceRecord[]>(() => {
    if (!currentModuleSupportsWrite || !activeSessionRouteKey) return [];
    if (routeEntry.sessionRouteKey !== activeSessionRouteKey) return [];
    const myEnteredMs = routeEntry.enteredAtMs;
    const priorSet = new Set(routeEntry.priorWriterIdsOnEntry);
    return activeWriters.filter((w) => {
      if (
        w.moduleId !== effectiveRoute.moduleId ||
        (w.submoduleId ?? null) !== (effectiveRoute.submoduleId ?? null)
      ) {
        return false;
      }
      if (priorSet.has(w.id)) return true;
      const otherEnteredMs = Date.parse(w.enteredMenuAt);
      if (!Number.isFinite(otherEnteredMs)) return true;
      // Solo mostrar modal al segundo usuario que accede (margen de 1.5s por desfase de relojes)
      return otherEnteredMs <= myEnteredMs + 1500;
    });
  }, [
    activeSessionRouteKey,
    activeWriters,
    currentModuleSupportsWrite,
    effectiveRoute.moduleId,
    effectiveRoute.submoduleId,
    routeEntry.enteredAtMs,
    routeEntry.priorWriterIdsOnEntry,
    routeEntry.sessionRouteKey,
  ]);

  const currentConflictKey = useMemo(() => {
    if (priorWritersInCurrentMenu.length === 0) return null;
    const writerIds = priorWritersInCurrentMenu
      .map((w) => w.id)
      .sort()
      .join(',');
    return `${currentRouteKey}::${writerIds}`;
  }, [currentRouteKey, priorWritersInCurrentMenu]);

  const showConcurrentEditorModal = Boolean(
    canUserEnterWorkspace &&
      currentConflictKey &&
      dismissedConflictKey !== currentConflictKey
  );

  if (authLoading || (authUser && profileLoading && !userProfile)) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#F4F8FC] text-slate-700">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
          <Loader2 className="h-5 w-5 animate-spin text-[#0B5CAD]" aria-hidden="true" />
          <span className="text-xs font-medium">Verificando sesión y permisos...</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <LoginScreen
          expiredNotice={sessionExpiredNotice}
          onClearExpiredNotice={() => setSessionExpiredNotice(false)}
          onNotify={notify}
        />
      </div>
    );
  }

  if (
    !userProfile &&
    profileError &&
    isPasswordProvider &&
    !authUser.emailVerified &&
    !isInternalUsernameAccount
  ) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <EmailVerificationScreen
          userEmail={authUser.email ?? ''}
          onCheckVerified={handleCheckEmailVerified}
          onSignOut={() => void handleSignOut()}
          onNotify={notify}
        />
      </div>
    );
  }

  if (profileError && !userProfile) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <PendingAuthorizationScreen
          mode="error"
          profile={null}
          userEmail={authUser.email ?? ''}
          errorMessage={profileError}
          checking={profileLoading}
          onRecheck={() => void verifyUserProfile()}
          onSignOut={() => void handleSignOut()}
        />
      </div>
    );
  }

  if (userProfile?.debeCambiarPassword) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <ForcePasswordChangeModal
          profile={userProfile}
          userEmail={authUser.email ?? ''}
          onPasswordChanged={() => {
            notify(
              'Contraseña actualizada',
              'Tu nueva contraseña ha sido guardada en Firebase exitosamente.',
              'success'
            );
            void verifyUserProfile();
          }}
          onSignOut={() => void handleSignOut()}
        />
      </div>
    );
  }

  if (!isUserAuthorized(userProfile, rolesList)) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <PendingAuthorizationScreen
          mode={userProfile?.estado === 'bloqueado' ? 'blocked' : 'pending'}
          profile={userProfile}
          userEmail={authUser.email ?? ''}
          checking={profileLoading}
          onRecheck={() => void verifyUserProfile()}
          onSignOut={() => void handleSignOut()}
        />
      </div>
    );
  }

  return (
    <AppDataProvider
      authUserId={authUser.uid}
      allowedModuleIds={allowedModuleIds}
    >
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />

        <div className="print-shell flex h-screen w-full overflow-hidden bg-[#F4F8FC]">
          <Sidebar
            activeModule={effectiveRoute.moduleId}
            activeSubmodule={effectiveRoute.submoduleId}
            mobileOpen={mobileMenuOpen}
            session={userSessionInfo}
            allowedModuleIds={allowedModuleIds}
            activeWriters={activeWriters}
            onCloseMobile={() => setMobileMenuOpen(false)}
            onNavigate={navigate}
            onOpenProfile={() => setProfileOpen(true)}
            onSignOut={() => void handleSignOut()}
          />

          <div className="print-shell-inner flex min-w-0 flex-1 flex-col overflow-hidden">
            <Header
              activeModule={effectiveRoute.moduleId}
              activeSubmodule={effectiveRoute.submoduleId}
              session={userSessionInfo}
              allowedModuleIds={allowedModuleIds}
              activeWriters={activeWriters}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              onOpenSystemInfo={() => setSystemInfoOpen(true)}
              onOpenProfile={() => setProfileOpen(true)}
              onNavigate={navigate}
              onSignOut={() => void handleSignOut()}
            />

            <main className="print-main workspace-scroll flex-1 overflow-y-auto p-4 lg:p-6">
              <div className="mx-auto max-w-[1400px]">
                {isCurrentModuleReadOnly && (
                  <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
                    <Eye className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
                    <div>
                      <span className="font-semibold">Modo solo lectura ({activeRoleDef.nombre}):</span>{' '}
                      puedes consultar e imprimir la información de este módulo, pero las operaciones de registro, edición o eliminación están bloqueadas por seguridad.
                    </div>
                  </div>
                )}

                {effectiveRoute.moduleId === 'dashboard' && (
                  <DashboardView allowedModuleIds={allowedModuleIds} onNavigate={navigate} />
                )}

                {effectiveRoute.moduleId === 'generales' && (
                  <GeneralesView
                    activeSubmodule={effectiveRoute.submoduleId}
                    readOnly={isCurrentModuleReadOnly}
                    currentUserLabel={userSessionInfo.displayName}
                    activeWriters={activeWriters}
                    onSelectSubmodule={(sub) => navigate('generales', sub)}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'control_combustible' && (
                  <CombustibleView
                    activeSubmodule={effectiveRoute.submoduleId}
                    readOnly={isCurrentModuleReadOnly}
                    isAdmin={isProfileAdmin(userProfile, rolesList)}
                    currentUserLabel={userSessionInfo.displayName}
                    activeWriters={activeWriters}
                    onSelectSubmodule={(sub) => navigate('control_combustible', sub)}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'distribuciones' && (
                  <DistribucionesView
                    activeSubmodule={effectiveRoute.submoduleId}
                    readOnly={isCurrentModuleReadOnly}
                    currentUserLabel={userSessionInfo.displayName}
                    onSelectSubmodule={(sub) => navigate('distribuciones', sub)}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'electricidad' && (
                  <ElectricidadView
                    activeSubmodule={effectiveRoute.submoduleId}
                    readOnly={isCurrentModuleReadOnly}
                    currentUserLabel={userSessionInfo.displayName}
                    onSelectSubmodule={(sub) => navigate('electricidad', sub)}
                    onGoToMasterCatalog={() => navigate('generales', 'servicios_electricos')}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'grupo_electrogeno' && (
                  <GrupoElectrogenoView
                    activeSubmodule={effectiveRoute.submoduleId}
                    readOnly={isCurrentModuleReadOnly}
                    currentUserLabel={userSessionInfo.displayName}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'agua' &&
                  effectiveRoute.submoduleId === 'operaciones' && (
                    <OperacionesView
                      readOnly={isCurrentModuleReadOnly}
                      currentUserLabel={userSessionInfo.displayName}
                      onGoToMasterCatalog={() => navigate('generales', 'servicios_electricos')}
                      onNotify={notify}
                    />
                  )}

                {effectiveRoute.moduleId === 'agua' &&
                  effectiveRoute.submoduleId !== 'operaciones' && (
                    <AguaView onNotify={notify} />
                  )}

                {effectiveRoute.moduleId === 'transporte' && (
                  <TransporteView
                    activeSubmodule={effectiveRoute.submoduleId}
                    readOnly={isCurrentModuleReadOnly}
                    activeWriters={activeWriters}
                    onSelectSubmodule={(sub) => navigate('transporte', sub)}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'reportes' && (
                  <ReportesView
                    activeSubmodule={effectiveRoute.submoduleId}
                    allowedModuleIds={allowedModuleIds}
                    onNavigateModule={navigate}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'usuarios' && isProfileAdmin(userProfile, rolesList) && (
                  <UsuariosView
                    currentUserId={authUser.uid}
                    currentUserLabel={userSessionInfo.displayName}
                    onRolesChanged={setRolesList}
                    onNotify={notify}
                  />
                )}
              </div>
            </main>
          </div>

          <FloatingAlertButton
            visible={
              allowedModuleIds.includes('reportes') &&
              !(
                effectiveRoute.moduleId === 'reportes' &&
                effectiveRoute.submoduleId === 'alertas'
              )
            }
            onOpenAlerts={() => navigate('reportes', 'alertas')}
          />

          <ConcurrentEditorModal
            open={showConcurrentEditorModal}
            moduleId={effectiveRoute.moduleId}
            submoduleId={effectiveRoute.submoduleId}
            activeWriters={priorWritersInCurrentMenu}
            onReturnToDashboard={() => {
              if (currentConflictKey) {
                setDismissedConflictKey(currentConflictKey);
              }
              navigate('dashboard', null);
            }}
            onContinue={() => {
              if (currentConflictKey) {
                setDismissedConflictKey(currentConflictKey);
              }
            }}
          />

          {userProfile && (
            <UserProfileModal
              open={profileOpen}
              profile={userProfile}
              roles={rolesList}
              activeRoleName={activeRoleDef.nombre}
              isPasswordProvider={isPasswordProvider}
              onClose={() => setProfileOpen(false)}
              onDisplayNameUpdated={(nextName) => {
                setUserProfile((prev) =>
                  prev ? { ...prev, nombreCompleto: nextName } : prev
                );
              }}
              onPasswordUpdated={() => {
                setUserProfile((prev) =>
                  prev ? { ...prev, debeCambiarPassword: false } : prev
                );
              }}
              onNotify={notify}
            />
          )}

          <Modal
            open={sessionTimeout.warningOpen}
            title="Tu sesión está por expirar"
            subtitle="Por seguridad, cerraremos la sesión tras un periodo de inactividad."
            onClose={sessionTimeout.extendSession}
            maxWidthClass="max-w-md"
            footer={
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cerrar sesión
                </button>
                <button
                  type="button"
                  onClick={sessionTimeout.extendSession}
                  className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685]"
                >
                  Mantener sesión activa
                </button>
              </div>
            }
          >
            <div className="flex items-start gap-3 text-xs text-slate-700">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="leading-relaxed">
                Tu sesión se cerrará automáticamente en{' '}
                <strong className="font-mono text-slate-900">
                  {sessionTimeout.secondsRemaining} s
                </strong>
                . Haz clic en <strong>Mantener sesión activa</strong> para continuar trabajando sin
                perder tu contexto.
              </p>
            </div>
          </Modal>

          <Modal
            open={systemInfoOpen}
            title="Estado estructural del sistema · EAAAM"
            subtitle="Transparencia de etapa y componentes implementados"
            onClose={() => setSystemInfoOpen(false)}
            footer={
              <button
                type="button"
                onClick={() => setSystemInfoOpen(false)}
                className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
              >
                Entendido
              </button>
            }
          >
            <div className="space-y-4 text-xs text-slate-600">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-semibold text-slate-900">1. Implementado y conectado</p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  <li>Autenticación dual (Google y usuario/contraseña), registro configurable, verificación de correo, recuperación segura y control de acceso por roles (RBAC).</li>
                  <li>Protección de sesiones por inactividad, caché temporal en memoria para datos no sensibles y validación de tokens en servidor.</li>
                  <li>Persistencia y sincronización en tiempo real en Firebase Firestore para Generales, Control de Combustible, Electricidad, Distribuciones, Grupo Electrógeno y Agua / Operaciones.</li>
                  <li>Presencia en tiempo real de usuarios con permiso de escritura por menú y submenú, con advertencia ante edición concurrente.</li>
                </ul>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <p className="font-semibold text-slate-900">2. Estado del backend ({BACKEND_STATUS.provider})</p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  <li>{BACKEND_STATUS.note}</li>
                  <li>Los módulos Agua y Transporte permanecen en definición funcional.</li>
                </ul>
              </div>
            </div>
          </Modal>
        </div>
      </div>
    </AppDataProvider>
  );
}
