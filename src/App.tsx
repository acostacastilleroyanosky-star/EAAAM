import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Loader2, Eye } from 'lucide-react';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { Modal } from './components/ui/Modal';
import { ToastContainer, type ToastItem, type ToastVariant } from './components/ui/ToastContainer';
import { getDefaultSubmodule, NAVIGATION_MODULES } from './config/navigation';
import { AppDataProvider } from './context/AppDataContext';
import { AguaView } from './modules/agua/AguaView';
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
  isSecuritySchemaMissingError,
} from './services/authProfileRepository';
import { BACKEND_STATUS, isSupabaseConfigured, supabase } from './services/supabaseClient';
import {
  CONFIGURABLE_MODULES,
  findRoleDefinition,
  getAllowedModules,
  getEffectiveModuleAccess,
  isProfileAdmin,
  isUserAuthorized,
  type RoleDefinitionRecord,
  type UserProfileRecord,
} from './types/auth';
import type { AppRoute, ModuleId, SubmoduleId, UserSessionInfo } from './types/navigation';

const DIRECT_WORKSPACE_SESSION: UserSessionInfo = {
  email: 'gestion@eaaam.cu',
  displayName: 'Entorno de Trabajo',
  roleLabel: 'Acceso directo · Sin Supabase',
  authMode: 'acceso_directo',
};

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
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [rolesList, setRolesList] = useState<RoleDefinitionRecord[]>([]);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [securitySchemaMissing, setSecuritySchemaMissing] = useState<boolean>(false);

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
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setAuthSession(data.session ?? null);
      })
      .finally(() => {
        if (mounted) setAuthLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setAuthSession(nextSession ?? null);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const verifyUserProfile = useCallback(async () => {
    if (!isSupabaseConfigured || !authSession?.user) {
      setUserProfile(null);
      setRolesList([]);
      setProfileError(null);
      setSecuritySchemaMissing(false);
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    setProfileError(null);
    setSecuritySchemaMissing(false);

    try {
      const { profile, roles } = await ensureCurrentUserProfile();
      setUserProfile(profile);
      setRolesList(roles);
    } catch (err) {
      setUserProfile(null);
      if (isSecuritySchemaMissingError(err)) {
        setSecuritySchemaMissing(true);
      } else {
        setProfileError(
          err instanceof Error
            ? err.message
            : 'No se pudo verificar el rol y autorización del usuario.'
        );
      }
    } finally {
      setProfileLoading(false);
    }
  }, [authSession?.user]);

  useEffect(() => {
    void verifyUserProfile();
  }, [verifyUserProfile]);

  const handleSignOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setAuthSession(null);
    setUserProfile(null);
    setRolesList([]);
    setProfileError(null);
    setSecuritySchemaMissing(false);
    notify('Sesión cerrada', 'Has salido del entorno autenticado.', 'info');
  }, [notify]);

  const activeRoleDef = useMemo(
    () => findRoleDefinition(userProfile?.rol ?? 'pendiente', rolesList),
    [rolesList, userProfile?.rol]
  );

  const userSessionInfo: UserSessionInfo = useMemo(() => {
    if (!isSupabaseConfigured) {
      return DIRECT_WORKSPACE_SESSION;
    }
    const email = userProfile?.email || authSession?.user?.email || 'usuario@eaaam.cu';
    const metaName =
      userProfile?.nombreCompleto ||
      (typeof authSession?.user?.user_metadata?.full_name === 'string'
        ? authSession.user.user_metadata.full_name.trim()
        : '');
    const roleLabel = userProfile ? activeRoleDef.nombre : 'Verificando rol';
    return {
      email,
      displayName: metaName || email.split('@')[0] || 'Usuario EAAAM',
      roleLabel,
      authMode: 'supabase_pendiente',
    };
  }, [activeRoleDef.nombre, authSession, userProfile]);

  const allowedModuleIds = useMemo<ModuleId[] | undefined>(() => {
    if (!isSupabaseConfigured) return undefined;
    if (!userProfile) return [];
    return getAllowedModules(userProfile, rolesList);
  }, [rolesList, userProfile]);

  const effectiveRoute = useMemo<AppRoute>(() => {
    if (!allowedModuleIds) {
      return route.moduleId === 'usuarios' ? { moduleId: 'dashboard', submoduleId: null } : route;
    }
    if (allowedModuleIds.includes(route.moduleId)) {
      return route;
    }
    return { moduleId: 'dashboard', submoduleId: null };
  }, [allowedModuleIds, route]);

  const isCurrentModuleReadOnly = useMemo(() => {
    if (!isSupabaseConfigured || !userProfile) return false;
    const modMeta = CONFIGURABLE_MODULES.find((m) => m.id === effectiveRoute.moduleId);
    if (!modMeta?.supportsWrite) return false;
    return getEffectiveModuleAccess(userProfile, rolesList, effectiveRoute.moduleId) === 'lectura';
  }, [effectiveRoute.moduleId, rolesList, userProfile]);

  if (isSupabaseConfigured && (authLoading || (authSession && profileLoading && !userProfile))) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#F4F6F9] text-slate-700">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
          <Loader2 className="h-5 w-5 animate-spin text-[#1E3A5F]" aria-hidden="true" />
          <span className="text-xs font-medium">Verificando sesión y permisos en Supabase...</span>
        </div>
      </div>
    );
  }

  if (isSupabaseConfigured && !authSession) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <LoginScreen onNotify={notify} />
      </div>
    );
  }

  if (isSupabaseConfigured && securitySchemaMissing) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <PendingAuthorizationScreen
          mode="schema_missing"
          profile={null}
          userEmail={authSession?.user?.email ?? ''}
          checking={profileLoading}
          onRecheck={() => void verifyUserProfile()}
          onSignOut={() => void handleSignOut()}
        />
      </div>
    );
  }

  if (isSupabaseConfigured && profileError && !userProfile) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <PendingAuthorizationScreen
          mode="error"
          profile={null}
          userEmail={authSession?.user?.email ?? ''}
          errorMessage={profileError}
          checking={profileLoading}
          onRecheck={() => void verifyUserProfile()}
          onSignOut={() => void handleSignOut()}
        />
      </div>
    );
  }

  if (isSupabaseConfigured && !isUserAuthorized(userProfile, rolesList)) {
    return (
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <PendingAuthorizationScreen
          mode={userProfile?.estado === 'bloqueado' ? 'blocked' : 'pending'}
          profile={userProfile}
          userEmail={authSession?.user?.email ?? ''}
          checking={profileLoading}
          onRecheck={() => void verifyUserProfile()}
          onSignOut={() => void handleSignOut()}
        />
      </div>
    );
  }

  return (
    <AppDataProvider authUserId={authSession?.user?.id ?? null}>
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />

        <div className="flex h-screen w-full overflow-hidden bg-[#F4F6F9]">
          <Sidebar
            activeModule={effectiveRoute.moduleId}
            activeSubmodule={effectiveRoute.submoduleId}
            mobileOpen={mobileMenuOpen}
            session={userSessionInfo}
            allowedModuleIds={allowedModuleIds}
            onCloseMobile={() => setMobileMenuOpen(false)}
            onNavigate={navigate}
            onSignOut={isSupabaseConfigured ? () => void handleSignOut() : undefined}
          />

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <Header
              activeModule={effectiveRoute.moduleId}
              activeSubmodule={effectiveRoute.submoduleId}
              session={userSessionInfo}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              onOpenSystemInfo={() => setSystemInfoOpen(true)}
              onSignOut={isSupabaseConfigured ? () => void handleSignOut() : undefined}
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
                    onSelectSubmodule={(sub) => navigate('generales', sub)}
                    onNotify={notify}
                  />
                )}

                {effectiveRoute.moduleId === 'control_combustible' && (
                  <CombustibleView
                    activeSubmodule={effectiveRoute.submoduleId}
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
                    currentUserId={authSession?.user?.id ?? ''}
                    onRolesChanged={setRolesList}
                    onNotify={notify}
                  />
                )}
              </div>
            </main>
          </div>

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
                  <li>Autenticación con Supabase Auth (inicio de sesión, registro y cierre de sesión).</li>
                  <li>Persistencia en Supabase para Generales (8 tablas) y capa de repositorio lista para Combustible, Electricidad, Distribuciones y Grupo Electrógeno.</li>
                  <li>Layout empresarial con barra lateral azul oscuro responsive, encabezado con ruta contextual y área de trabajo clara.</li>
                  <li>Componentes reutilizables: tablas con búsqueda/filtros, tarjetas KPI, modales accesibles y notificaciones toast.</li>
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
