import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  HelpCircle,
  KeyRound,
  LogOut,
  Menu,
  User,
} from 'lucide-react';
import { NAVIGATION_MODULES, getModuleById, getSubmoduleById } from '../../config/navigation';
import type { UserPresenceRecord } from '../../services/presenceRepository';
import type { ModuleId, SubmoduleId, UserSessionInfo } from '../../types/navigation';

interface HeaderProps {
  activeModule: ModuleId;
  activeSubmodule: SubmoduleId | null;
  session: UserSessionInfo;
  allowedModuleIds?: ModuleId[];
  activeWriters?: UserPresenceRecord[];
  onOpenMobileMenu: () => void;
  onOpenSystemInfo: () => void;
  onOpenProfile?: () => void;
  onNavigate?: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
  onSignOut?: () => void;
}

const SHORT_MODULE_LABELS: Record<ModuleId, string> = {
  dashboard: 'Dashboard',
  generales: 'Generales',
  control_combustible: 'Combustible',
  distribuciones: 'Distribuciones',
  electricidad: 'Electricidad',
  grupo_electrogeno: 'GEE',
  operaciones: 'Operaciones',
  agua: 'Agua',
  transporte: 'Transporte',
  reportes: 'Reportes',
  usuarios: 'Usuarios',
};

export function Header({
  activeModule,
  activeSubmodule,
  session,
  allowedModuleIds,
  activeWriters = [],
  onOpenMobileMenu,
  onOpenSystemInfo,
  onOpenProfile,
  onNavigate,
  onSignOut,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const currentModule = getModuleById(activeModule);
  const currentSub = getSubmoduleById(activeModule, activeSubmodule);

  const visibleTopModules = allowedModuleIds
    ? NAVIGATION_MODULES.filter((m) => allowedModuleIds.includes(m.id))
    : NAVIGATION_MODULES.filter((m) => m.id !== 'usuarios');

  const writersHere = activeWriters.filter(
    (w) =>
      w.moduleId === activeModule &&
      (w.submoduleId ?? null) === (activeSubmodule ?? null)
  );

  const writersLabel =
    writersHere.length === 1
      ? writersHere[0].displayName
      : writersHere.length > 1
        ? `${writersHere[0].displayName} +${writersHere.length - 1}`
        : '';

  const initials =
    session.displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'EA';

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  return (
    <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-4 bg-[#0B4F8A] px-3 text-white shadow-xs lg:px-5">
      {/* Izquierda: Menú móvil + Marca */}
      <div className="flex min-w-0 shrink-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menú lateral"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-blue-100 hover:bg-white/10 hover:text-white lg:hidden focus-visible:outline-2 focus-visible:outline-white"
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('dashboard', null)}
          className="flex shrink-0 items-center gap-2.5 rounded-lg pr-1 text-left focus-visible:outline-2 focus-visible:outline-white"
        >
          <img
            src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
            alt="Logo Aguas Mariel EAAAM"
            className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain p-0.5"
          />
          <span className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap">
            EAAAM
          </span>
        </button>

        {/* Ruta móvil */}
        <span className="truncate text-xs font-medium text-blue-100 lg:hidden">
          {currentSub ? `${currentModule.label} / ${currentSub.label}` : currentModule.label}
        </span>
      </div>

      {/* Centro: Navegación horizontal de módulos (estilo empresarial azul) */}
      {onNavigate && (
        <nav
          aria-label="Módulos principales"
          className="sidebar-scroll hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto px-2 lg:flex"
        >
          {visibleTopModules.map((mod) => {
            const active = activeModule === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate(mod.id, mod.submodules[0]?.id ?? null)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                  active
                    ? 'bg-[#1B7CD6] text-white'
                    : 'text-blue-100 hover:bg-white/10 hover:text-white'
                }`}
              >
                {SHORT_MODULE_LABELS[mod.id]}
              </button>
            );
          })}
        </nav>
      )}

      {/* Derecha: Presencia activa + menú de usuario */}
      <div className="flex shrink-0 items-center gap-2.5">
        {writersHere.length > 0 && (
          <div
            title={`Editando en este apartado: ${writersLabel}`}
            className="hidden max-w-[160px] items-center gap-1.5 rounded-md bg-white/12 px-2 py-1 text-[11px] font-medium text-emerald-200 xl:inline-flex"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300" aria-hidden="true" />
            <span className="truncate">{writersLabel}</span>
          </div>
        )}

        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="flex items-center gap-2 rounded-lg py-1 pr-2 pl-1 text-left transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-[#0B4F8A]">
              {initials}
            </div>
            <div className="hidden min-w-0 sm:block">
              <p className="max-w-[130px] truncate text-xs font-semibold leading-tight text-white">
                {session.displayName}
              </p>
              <p className="max-w-[130px] truncate text-[10px] leading-tight text-blue-200">
                {session.roleLabel}
              </p>
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-blue-200" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 text-slate-800 shadow-lg"
            >
              <div className="border-b border-slate-100 px-3.5 py-2.5">
                <p className="truncate text-xs font-semibold text-slate-900">
                  {session.displayName}
                </p>
                <p className="truncate text-[11px] text-slate-500">{session.email}</p>
                <p className="mt-0.5 text-[10px] font-medium text-[#0B5CAD]">
                  {session.roleLabel}
                </p>
              </div>

              {onOpenProfile && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenProfile();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-[#EAF3FC] hover:text-[#0B4F8A]"
                >
                  <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Mi perfil y contraseña</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSystemInfo();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-[#EAF3FC] hover:text-[#0B4F8A]"
              >
                <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Estado del sistema</span>
              </button>

              {onOpenProfile && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenProfile();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-[#EAF3FC] hover:text-[#0B4F8A]"
                >
                  <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Seguridad de la cuenta</span>
                </button>
              )}

              {onSignOut && (
                <div className="mt-1 border-t border-slate-100 pt-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Cerrar sesión</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
