import { HelpCircle, LogOut, Menu } from 'lucide-react';
import { getModuleById, getSubmoduleById } from '../../config/navigation';
import type { ModuleId, SubmoduleId, UserSessionInfo } from '../../types/navigation';

interface HeaderProps {
  activeModule: ModuleId;
  activeSubmodule: SubmoduleId | null;
  session: UserSessionInfo;
  onOpenMobileMenu: () => void;
  onOpenSystemInfo: () => void;
  onSignOut?: () => void;
}

export function Header({
  activeModule,
  activeSubmodule,
  session,
  onOpenMobileMenu,
  onOpenSystemInfo,
  onSignOut,
}: HeaderProps) {
  const currentModule = getModuleById(activeModule);
  const currentSub = getSubmoduleById(activeModule, activeSubmodule);

  const initials = session.displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'EA';

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-6">
      {/* Izquierda: Menú móvil + Ruta contextual */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menú lateral"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Ruta actual" className="flex min-w-0 items-center gap-2 text-sm">
          <span className="truncate font-semibold text-slate-900">{currentModule.label}</span>
          {currentSub && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                /
              </span>
              <span className="truncate font-medium text-slate-500">{currentSub.label}</span>
            </>
          )}
        </nav>
      </div>

      {/* Derecha: Herramienta de estado estructural + Perfil usuario + Salida */}
      <div className="flex shrink-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenSystemInfo}
          className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <HelpCircle className="h-3.5 w-3.5 text-[#1E3A5F]" aria-hidden="true" />
          Estado del sistema
        </button>

        <div className="hidden md:flex items-center gap-2.5 border-l border-slate-200 pl-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#162B49] text-xs font-semibold text-white">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="max-w-[160px] truncate text-xs font-semibold text-slate-900">
              {session.displayName}
            </p>
            <p className="max-w-[160px] truncate text-[11px] text-slate-500">{session.roleLabel}</p>
          </div>
        </div>

        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            title="Cerrar sesión"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <LogOut className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        )}
      </div>
    </header>
  );
}
