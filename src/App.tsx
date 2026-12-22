import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Eye, Loader2 } from 'lucide-react';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { ConcurrentEditorModal } from './components/ui/ConcurrentEditorModal';
import { Modal } from './components/ui/Modal';
import { ToastContainer, type ToastItem, type ToastVariant } from './components/ui/ToastContainer';
import { getDefaultSubmodule, NAVIGATION_MODULES } from './config/navigation';
import { AppDataProvider } from './context/AppDataContext';
import { AguaView } from './modules/agua/AguaView';
import { ForcePasswordChangeModal } from './modules/auth/ForcePasswordChangeModal';
import { LoginScreen } from './modules/auth/LoginScreen';
import { PendingAuthorizationScreen } from './modules/auth/PendingAuthorizationScreen';
import { CombustibleView } from './modules/combustible/CombustibleView';
import { DashboardView } from './modules/dashboard/DashboardView';
import { DistribucionesView } from './modules/distribuciones/DistribucionesView';
import { ElectricidadView } from './modules/electricidad/ElectricidadView';
import { GeneralesView } from './modules/generales/GeneralesView';
import { GrupoElectrogenoView } from './modules/grupoElectrogeno/GrupoElectrogenoView';
import { ReportesView } from './modules/reportes/ReportesView';
import { TransporteView } from './modules/transporte/TransporteView';
import { UsuariosView } from './modules/usuarios/UsuariosView';
import {
  ensureCurrentUserProfile,
  subscribeCurrentUserProfileAndRoles,
} from './services/authProfileRepository';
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
  canWriteModule,
  findRoleDefinition,
  getAllowedModules,
  getEffectiveModuleAccess,
  isProfileAdmin,
  isUserAuthorized,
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
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setAuthUser(nextUser);
      setAuthLoading(false);
      if (nextUser) {
        void testConnection();
      }
    });
    return unsubscribe;
  }, []);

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

  const handleSignOut = useCallback(async () => {
    if (authUser?.uid) {
      await clearUserPresence(authUser.uid);
    }
    await signOut(auth);
    setAuthUser(null);
    setUserProfile(null);
    setRolesList([]);
    setProfileError(null);
    setVerifiedUid(null);
    setRawPresence([]);
    notify('Sesión cerrada', 'Has salido del entorno autenticado.', 'info');
  }, [authUser?.uid, notify]);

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
      return route;
    }
    const fallback = allowedModuleIds[0] ?? 'dashboard';
    return { moduleId: fallback, submoduleId: getDefaultSubmodule(fallback) };
  }, [allowedModuleIds, route]);

  const isCurrentModuleReadOnly = useMemo(() => {
    if (!userProfile) return false;
    const modMeta = CONFIGURABLE_MODULES.find((m) => m.id === effectiveRoute.moduleId);
    if (!modMeta?.supportsWrite) return false;
    return getEffectiveModuleAccess(userProfile, rolesList, effectiveRoute.moduleId) === 'lectura';
  }, [effectiveRoute.moduleId, rolesList, userProfile]);

  const canUserEnterWorkspace = Boolean(
    authUser &&
      userProfile &&
      !userProfile.debeCambiarPassword &&
      isUserAuthorized(userProfile, rolesList)
  );

  const currentModuleSupportsWrite = useMemo(() => {
    const modMeta = CONFIGURABLE_MODULES.find((m) => m.id === effectiveRoute.moduleId);
    return modMeta ? modMeta.supportsWrite : effectiveRoute.moduleId === 'usuarios';
  }, [effectiveRoute.moduleId]);

  const currentModuleCanWrite = useMemo(() => {
    if (!canUserEnterWorkspace || !userProfile || !currentModuleSupportsWrite) return false;
    return canWriteModule(userProfile, rolesList, effectiveRoute.moduleId);
  }, [canUserEnterWorkspace, currentModuleSupportsWrite, effectiveRoute.moduleId, rolesList, userProfile]);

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
      <div className="flex min-h-screen w-full items-center justify-center bg-[#F4F6F9] text-slate-700">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
          <Loader2 className="h-5 w-5 animate-spin text-[#1E3A5F]" aria-hidden="true" />
          <span className="text-xs font-medium">Verificando sesión y permisos en Firebase...</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <LoginScreen onNotify={notify} />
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

        <div className="flex h-screen w-full overflow-hidden bg-[#F4F6F9]">
          <Sidebar
            activeModule={effectiveRoute.moduleId}
            activeSubmodule={effectiveRoute.submoduleId}
            mobileOpen={mobileMenuOpen}
            session={userSessionInfo}
            allowedModuleIds={allowedModuleIds}
            activeWriters={activeWriters}
            onCloseMobile={() => setMobileMenuOpen(false)}
            onNavigate={navigate}
            onSignOut={() => void handleSignOut()}
          />

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <Header
              activeModule={effectiveRoute.moduleId}
              activeSubmodule={effectiveRoute.submoduleId}
              session={userSessionInfo}
              activeWriters={activeWriters}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              onOpenSystemInfo={() => setSystemInfoOpen(true)}
              onSignOut={() => void handleSignOut()}
            />

            <main className="workspace-scroll flex-1 overflow-y-auto p-4 lg:p-6">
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
                    activeWriters={activeWriters}
                    onSelectSubmodule={(sub) => navigate('generales', sub)}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'control_combustible' && (
                  <CombustibleView
                    activeSubmodule={effectiveRoute.submoduleId}
                    activeWriters={activeWriters}
                    onSelectSubmodule={(sub) => navigate('control_combustible', sub)}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'distribuciones' && (
                  <DistribucionesView
                    activeSubmodule={effectiveRoute.submoduleId}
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
                    currentUserLabel={userSessionInfo.displayName}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'agua' && <AguaView onNotify={notify} />}

                {effectiveRoute.moduleId === 'transporte' && (
                  <TransporteView
                    activeSubmodule={effectiveRoute.submoduleId}
                    activeWriters={activeWriters}
                    onSelectSubmodule={(sub) => navigate('transporte', sub)}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'reportes' && (
                  <ReportesView
                    onNavigateModule={navigate}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'usuarios' && isProfileAdmin(userProfile, rolesList) && (
                  <UsuariosView
                    currentUserId={authUser.uid}
                    onRolesChanged={setRolesList}
                    onNotify={notify}
                  />
                )}
              </div>
            </main>
          </div>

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

          <Modal
            open={systemInfoOpen}
            title="Estado estructural del sistema · EAAAM"
            subtitle="Transparencia de etapa y componentes implementados"
            onClose={() => setSystemInfoOpen(false)}
            footer={
              <button
                type="button"
                onClick={() => setSystemInfoOpen(false)}
                className="rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
              >
                Entendido
              </button>
            }
          >
            <div className="space-y-4 text-xs text-slate-600">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-semibold text-slate-900">1. Implementado y conectado</p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  <li>Autenticación dual (Google y usuario/contraseña administrado) mediante Firebase Auth y control de acceso por roles (RBAC).</li>
                  <li>Persistencia y sincronización en tiempo real en Firebase Firestore para Generales, Control de Combustible, Electricidad, Distribuciones y Grupo Electrógeno.</li>
                  <li>Presencia en tiempo real de usuarios con permiso de escritura por menú y submenú, con advertencia ante edición concurrente.</li>
                  <li>Layout empresarial con barra lateral azul oscuro responsive, encabezado con ruta contextual y área de trabajo clara.</li>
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
