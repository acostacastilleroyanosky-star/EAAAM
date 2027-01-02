import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Droplets,
  Fuel,
  Gauge,
  LayoutDashboard,
  LogOut,
  Settings,
  Share2,
  ShieldCheck,
  Truck,
  User,
  X,
  Zap,
} from 'lucide-react';
import { NAVIGATION_MODULES } from '../../config/navigation';
import { useSystemAlerts } from '../../modules/reportes/alertsEngine';
import type { UserPresenceRecord } from '../../services/presenceRepository';
import type { ModuleId, SubmoduleId, UserSessionInfo } from '../../types/navigation';

interface SidebarProps {
  activeModule: ModuleId;
  activeSubmodule: SubmoduleId | null;
  mobileOpen: boolean;
  session: UserSessionInfo;
  allowedModuleIds?: ModuleId[];
  activeWriters?: UserPresenceRecord[];
  onCloseMobile: () => void;
  onNavigate: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
  onOpenProfile?: () => void;
  onSignOut?: () => void;
}

const MODULE_ICONS: Record<ModuleId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  generales: Settings,
  control_combustible: Fuel,
  distribuciones: Share2,
  electricidad: Zap,
  grupo_electrogeno: Gauge,
  operaciones: Activity,
  agua: Droplets,
  transporte: Truck,
  reportes: BarChart3,
  usuarios: ShieldCheck,
};

function formatCompactWriters(writers: UserPresenceRecord[]): {
  shortName: string;
  tooltip: string;
} {
  if (writers.length === 0) return { shortName: '', tooltip: '' };
  const first = writers[0].displayName.trim().split(/\s+/)[0] || writers[0].displayName;
  const shortName = writers.length > 1 ? `${first} +${writers.length - 1}` : first;
  const tooltip = writers
    .map((w) => (w.roleLabel ? `${w.displayName} (${w.roleLabel})` : w.displayName))
    .join(', ');
  return { shortName, tooltip };
}

export function Sidebar({
  activeModule,
  activeSubmodule,
  mobileOpen,
  session,
  allowedModuleIds,
  activeWriters = [],
  onCloseMobile,
  onNavigate,
  onOpenProfile,
  onSignOut,
}: SidebarProps) {
  const visibleModules = allowedModuleIds
    ? NAVIGATION_MODULES.filter((m) => allowedModuleIds.includes(m.id))
    : NAVIGATION_MODULES.filter((m) => m.id !== 'usuarios');
  const alerts = useSystemAlerts();
  const canSeeAlerts = !allowedModuleIds || allowedModuleIds.includes('reportes');
  const alertCount = canSeeAlerts ? alerts.totalCount : 0;

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    setIsDesktop(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const [desktopExpandedGroups, setDesktopExpandedGroups] = useState<Set<ModuleId>>(() => {
    const activeDef = NAVIGATION_MODULES.find((m) => m.id === activeModule);
    return activeDef && activeDef.submodules.length > 0 ? new Set([activeModule]) : new Set();
  });

  const [mobileExpandedGroup, setMobileExpandedGroup] = useState<ModuleId | null>(() => {
    const activeDef = NAVIGATION_MODULES.find((m) => m.id === activeModule);
    return activeDef && activeDef.submodules.length > 0 ? activeModule : null;
  });

  useEffect(() => {
    const activeDef = NAVIGATION_MODULES.find((m) => m.id === activeModule);
    if (activeDef && activeDef.submodules.length > 0) {
      setMobileExpandedGroup(activeModule);
      setDesktopExpandedGroups((prev) => {
        if (prev.has(activeModule)) return prev;
        const next = new Set(prev);
        next.add(activeModule);
        return next;
      });
    } else {
      setMobileExpandedGroup(null);
    }
  }, [activeModule]);

  const handleModuleClick = (moduleId: ModuleId) => {
    const mod = NAVIGATION_MODULES.find((m) => m.id === moduleId);
    if (!mod) return;

    if (mod.submodules.length === 0) {
      setMobileExpandedGroup(null);
      onNavigate(moduleId, null);
      onCloseMobile();
      return;
    }

    if (isDesktop) {
      setDesktopExpandedGroups((prev) => {
        const next = new Set(prev);
        if (next.has(moduleId)) {
          next.delete(moduleId);
        } else {
          next.add(moduleId);
        }
        return next;
      });
    } else {
      setMobileExpandedGroup((prev) => (prev === moduleId ? null : moduleId));
    }

    if (activeModule !== moduleId) {
      onNavigate(moduleId, mod.submodules[0].id);
    }
  };

  return (
    <>
      {/* Overlay móvil */}
      <div
        className={`fixed inset-0 z-40 bg-slate-900/40 transition-opacity duration-200 lg:hidden ${
          mobileOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />

      <aside
        aria-label="Menú principal de módulos"
        className={`fixed inset-y-0 left-0 z-50 flex w-[252px] shrink-0 flex-col border-r border-slate-200 bg-white text-slate-700 transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        }`}
      >
        {/* Cabecera móvil del sidebar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 lg:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
              alt="Logo Aguas Mariel EAAAM"
              className="h-7 w-7 shrink-0 rounded-md border border-slate-200 object-contain lg:hidden"
            />
            <p className="truncate text-xs font-semibold text-slate-500">
              Selecciona un menú
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Cerrar menú lateral"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navegación clara por módulos */}
        <nav className="workspace-scroll flex-1 overflow-y-auto px-2.5 py-2.5">
          <ul className="space-y-0.5">
            {visibleModules.map((mod) => {
              const Icon = MODULE_ICONS[mod.id];
              const isCurrentModule = activeModule === mod.id;
              const hasSubmenus = mod.submodules.length > 0;
              const isOpen = isDesktop
                ? desktopExpandedGroups.has(mod.id)
                : mobileExpandedGroup === mod.id;
              const modWriters = activeWriters.filter((w) => w.moduleId === mod.id);
              const modBadge = formatCompactWriters(modWriters);

              return (
                <li key={mod.id}>
                  <button
                    type="button"
                    onClick={() => handleModuleClick(mod.id)}
                    aria-expanded={hasSubmenus ? isOpen : undefined}
                    title={modWriters.length > 0 ? `Editando aquí: ${modBadge.tooltip}` : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#1575D1] ${
                      isCurrentModule
                        ? 'bg-[#EAF3FC] font-semibold text-[#0B4F8A]'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isCurrentModule ? 'text-[#0B5CAD]' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{mod.label}</span>
                    {mod.id === 'reportes' && alertCount > 0 && (
                      <span
                        title={`${alertCount} ${alertCount === 1 ? 'alerta activa' : 'alertas activas'}`}
                        className="inline-flex h-4.5 min-w-[18px] shrink-0 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold leading-none text-white tabular-nums"
                      >
                        {alertCount > 99 ? '99+' : alertCount}
                      </span>
                    )}
                    {modWriters.length > 0 && (
                      <span className="inline-flex max-w-[72px] shrink-0 items-center gap-1 text-[10px] font-medium text-emerald-700">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                        <span className="truncate">{modBadge.shortName}</span>
                      </span>
                    )}
                    {hasSubmenus ? (
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                          isCurrentModule ? 'text-[#0B5CAD]' : 'text-slate-400'
                        } ${isOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    ) : isCurrentModule ? (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                    ) : null}
                  </button>

                  {hasSubmenus && isOpen && (
                    <ul className="mt-0.5 space-y-0.5 pl-6 pr-1">
                      {mod.submodules
                        .filter((sub) => {
                          if (mod.id === 'agua' && sub.id === 'operaciones') {
                            return !allowedModuleIds || allowedModuleIds.includes('operaciones');
                          }
                          return true;
                        })
                        .map((sub) => {
                        const isActiveSub = isCurrentModule && activeSubmodule === sub.id;
                        const subWriters = modWriters.filter(
                          (w) => (w.submoduleId ?? null) === sub.id
                        );
                        const subBadge = formatCompactWriters(subWriters);
                        return (
                          <li key={sub.id}>
                            <button
                              type="button"
                              onClick={() => {
                                onNavigate(mod.id, sub.id);
                                onCloseMobile();
                              }}
                              title={
                                subWriters.length > 0
                                  ? `Editando aquí: ${subBadge.tooltip}`
                                  : undefined
                              }
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#1575D1] ${
                                isActiveSub
                                  ? 'bg-[#0B5CAD] font-semibold text-white'
                                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                              }`}
                            >
                              <span className="min-w-0 truncate">{sub.label}</span>
                              {sub.id === 'alertas' && alertCount > 0 && (
                                <span
                                  className={`inline-flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-bold leading-none tabular-nums ${
                                    isActiveSub
                                      ? 'bg-amber-400 text-slate-900'
                                      : 'bg-red-600 text-white'
                                  }`}
                                >
                                  {alertCount > 99 ? '99+' : alertCount}
                                </span>
                              )}
                              {subWriters.length > 0 && (
                                <span
                                  className={`inline-flex max-w-[68px] shrink-0 items-center gap-1 text-[10px] font-medium ${
                                    isActiveSub ? 'text-emerald-200' : 'text-emerald-700'
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                      isActiveSub ? 'bg-emerald-300' : 'bg-emerald-500'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">{subBadge.shortName}</span>
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Pie compacto del perfil */}
        <div className="border-t border-slate-100 p-2.5">
          <div className="flex items-center gap-2 rounded-lg bg-[#F4F8FC] px-2.5 py-2">
            <button
              type="button"
              onClick={() => {
                onOpenProfile?.();
                onCloseMobile();
              }}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0B4F8A] text-white">
                <User className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-semibold text-slate-900">
                  {session.displayName}
                </p>
                <p className="truncate text-[10px] text-slate-500">{session.roleLabel}</p>
              </div>
            </button>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-red-700"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
