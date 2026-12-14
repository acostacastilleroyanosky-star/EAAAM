import { useEffect, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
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
  onSignOut?: () => void;
}

const MODULE_ICONS: Record<ModuleId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  generales: Settings,
  control_combustible: Fuel,
  distribuciones: Share2,
  electricidad: Zap,
  grupo_electrogeno: Gauge,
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
  onSignOut,
}: SidebarProps) {
  const visibleModules = allowedModuleIds
    ? NAVIGATION_MODULES.filter((m) => allowedModuleIds.includes(m.id))
    : NAVIGATION_MODULES.filter((m) => m.id !== 'usuarios');
  const [expandedGroup, setExpandedGroup] = useState<ModuleId | null>(() => {
    const activeDef = NAVIGATION_MODULES.find((m) => m.id === activeModule);
    return activeDef && activeDef.submodules.length > 0 ? activeModule : null;
  });

  useEffect(() => {
    const activeDef = NAVIGATION_MODULES.find((m) => m.id === activeModule);
    if (activeDef && activeDef.submodules.length > 0) {
      setExpandedGroup(activeModule);
    } else {
      setExpandedGroup(null);
    }
  }, [activeModule]);

  const handleModuleClick = (moduleId: ModuleId) => {
    const mod = NAVIGATION_MODULES.find((m) => m.id === moduleId);
    if (!mod) return;

    if (mod.submodules.length === 0) {
      setExpandedGroup(null);
      onNavigate(moduleId, null);
      onCloseMobile();
      return;
    }

    setExpandedGroup((prev) => (prev === moduleId ? null : moduleId));

    if (activeModule !== moduleId) {
      onNavigate(moduleId, mod.submodules[0].id);
    }
  };

  return (
    <>
      {/* Overlay móvil */}
      <div
        className={`fixed inset-0 z-40 bg-slate-950/50 transition-opacity duration-200 lg:hidden ${
          mobileOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />

      <aside
        aria-label="Menú principal de módulos"
        className={`fixed inset-y-0 left-0 z-50 flex w-[272px] shrink-0 flex-col bg-[#162B49] text-white transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Marca Institucional */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
              alt="Logo Aguas Mariel EAAAM"
              className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain p-0.5 shadow-sm"
            />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold tracking-tight text-white">
                EAAAM
              </p>
              <p className="truncate text-[11px] font-medium text-slate-300">
                Aguas Mariel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Cerrar menú lateral"
            className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navegación por módulos */}
        <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-2 text-[11px] font-semibold tracking-wide text-slate-400">
            Módulos del sistema
          </p>

          <ul className="space-y-1">
            {visibleModules.map((mod) => {
              const Icon = MODULE_ICONS[mod.id];
              const isCurrentModule = activeModule === mod.id;
              const hasSubmenus = mod.submodules.length > 0;
              const isOpen = expandedGroup === mod.id;
              const modWriters = activeWriters.filter((w) => w.moduleId === mod.id);
              const modBadge = formatCompactWriters(modWriters);

              return (
                <li key={mod.id}>
                  <button
                    type="button"
                    onClick={() => handleModuleClick(mod.id)}
                    aria-expanded={hasSubmenus ? isOpen : undefined}
                    title={modWriters.length > 0 ? `Editando aquí: ${modBadge.tooltip}` : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-left text-[14px] font-medium transition-all duration-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white ${
                      isCurrentModule
                        ? 'bg-white/15 text-white shadow-xs'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{mod.label}</span>
                    {modWriters.length > 0 && (
                      <span className="inline-flex max-w-[82px] shrink-0 items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                        <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        </span>
                        <span className="truncate">{modBadge.shortName}</span>
                      </span>
                    )}
                    {hasSubmenus && (
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  {hasSubmenus && isOpen && (
                    <ul className="mt-1 space-y-0.5 pl-7 pr-1">
                      {mod.submodules.map((sub) => {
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
                              className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-3 text-left text-xs transition-all duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white ${
                                isActiveSub
                                  ? 'bg-[#2563EB] font-medium text-white shadow-xs'
                                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
                              }`}
                            >
                              <span className="min-w-0 truncate">{sub.label}</span>
                              {subWriters.length > 0 && (
                                <span className="inline-flex max-w-[82px] shrink-0 items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                                  <span
                                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400"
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

        {/* Pie del entorno activo */}
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-2.5 rounded-lg bg-white/5 px-3 py-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-slate-200">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-white">{session.displayName}</p>
              <p className="truncate text-[11px] text-slate-300">{session.roleLabel}</p>
            </div>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
