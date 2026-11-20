import { useCallback, useEffect, useState } from 'react';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { Modal } from './components/ui/Modal';
import { ToastContainer, type ToastItem, type ToastVariant } from './components/ui/ToastContainer';
import { getDefaultSubmodule, NAVIGATION_MODULES } from './config/navigation';
import { AppDataProvider } from './context/AppDataContext';
import { AguaView } from './modules/agua/AguaView';
import { CombustibleView } from './modules/combustible/CombustibleView';
import { DashboardView } from './modules/dashboard/DashboardView';
import { DistribucionesView } from './modules/distribuciones/DistribucionesView';
import { ElectricidadView } from './modules/electricidad/ElectricidadView';
import { GeneralesView } from './modules/generales/GeneralesView';
import { GrupoElectrogenoView } from './modules/grupoElectrogeno/GrupoElectrogenoView';
import { ReportesView } from './modules/reportes/ReportesView';
import { TransporteView } from './modules/transporte/TransporteView';
import { BACKEND_STATUS } from './services/supabaseClient';
import type { AppRoute, ModuleId, SubmoduleId, UserSessionInfo } from './types/navigation';

const DIRECT_WORKSPACE_SESSION: UserSessionInfo = {
  email: 'gestion@eaaam.cu',
  displayName: 'Entorno de Trabajo',
  roleLabel: 'Acceso directo · Diseño progresivo',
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

  return (
    <AppDataProvider>
      <div className="min-h-screen w-full">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <div className="flex h-screen w-full overflow-hidden bg-[#F4F6F9]">
        <Sidebar
          activeModule={route.moduleId}
          activeSubmodule={route.submoduleId}
          mobileOpen={mobileMenuOpen}
          session={DIRECT_WORKSPACE_SESSION}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onNavigate={navigate}
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Header
            activeModule={route.moduleId}
            activeSubmodule={route.submoduleId}
            session={DIRECT_WORKSPACE_SESSION}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onOpenSystemInfo={() => setSystemInfoOpen(true)}
          />

            <main className="workspace-scroll flex-1 overflow-y-auto p-4 lg:p-6">
              <div className="mx-auto max-w-[1400px]">
                {route.moduleId === 'dashboard' && <DashboardView onNavigate={navigate} />}

                {route.moduleId === 'generales' && (
                  <GeneralesView
                    activeSubmodule={route.submoduleId}
                    onSelectSubmodule={(sub) => navigate('generales', sub)}
                    onNotify={notify}
                  />
                )}

                {route.moduleId === 'control_combustible' && (
                  <CombustibleView
                    activeSubmodule={route.submoduleId}
                    onSelectSubmodule={(sub) => navigate('control_combustible', sub)}
                    onNotify={notify}
                  />
                )}

                {route.moduleId === 'distribuciones' && (
                  <DistribucionesView
                    activeSubmodule={route.submoduleId}
                    currentUserLabel={DIRECT_WORKSPACE_SESSION.displayName}
                    onSelectSubmodule={(sub) => navigate('distribuciones', sub)}
                    onNotify={notify}
                  />
                )}

                {route.moduleId === 'electricidad' && (
                  <ElectricidadView
                    activeSubmodule={route.submoduleId}
                    onSelectSubmodule={(sub) => navigate('electricidad', sub)}
                    onGoToMasterCatalog={() => navigate('generales', 'servicios_electricos')}
                    onNotify={notify}
                  />
                )}

                {route.moduleId === 'grupo_electrogeno' && (
                  <GrupoElectrogenoView
                    activeSubmodule={route.submoduleId}
                    currentUserLabel={DIRECT_WORKSPACE_SESSION.displayName}
                    onNotify={notify}
                  />
                )}

                {route.moduleId === 'agua' && <AguaView onNotify={notify} />}

                {route.moduleId === 'transporte' && (
                  <TransporteView
                    activeSubmodule={route.submoduleId}
                    onSelectSubmodule={(sub) => navigate('transporte', sub)}
                    onNotify={notify}
                  />
                )}

                {route.moduleId === 'reportes' && (
                  <ReportesView
                    onNavigateModule={navigate}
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
                <p className="font-semibold text-slate-900">1. Implementado en la base actual</p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  <li>Acceso directo temporal al entorno de trabajo (autenticación desactivada mientras avanza el diseño).</li>
                  <li>Layout empresarial con barra lateral azul oscuro responsive, encabezado con ruta contextual y área de trabajo clara.</li>
                  <li>Estructura visual y navegación completa de los 7 módulos y sus submódulos.</li>
                  <li>Componentes reutilizables: tablas con búsqueda/filtros, tarjetas KPI, modales accesibles, vistas previas de formularios y notificaciones toast.</li>
                </ul>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <p className="font-semibold text-slate-900">2. Pendiente para próximas etapas</p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  <li>
                    Conexión real con {BACKEND_STATUS.provider} ({BACKEND_STATUS.note})
                  </li>
                  <li>Reactivación de pantalla de acceso, autenticación real por roles y políticas RLS en PostgreSQL.</li>
                  <li>Operaciones CRUD persistentes, cálculos contables de combustible y validaciones de negocio.</li>
                  <li>Definición funcional del módulo Agua y exportación real a Excel/PDF.</li>
                </ul>
              </div>
            </div>
          </Modal>
        </div>
      </div>
    </AppDataProvider>
  );
}
