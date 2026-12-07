import {
  AlertTriangle,
  Clock,
  Database,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { UserProfileRecord } from '../../types/auth';

interface PendingAuthorizationScreenProps {
  mode: 'pending' | 'blocked' | 'schema_missing' | 'error';
  profile: UserProfileRecord | null;
  userEmail: string;
  errorMessage?: string | null;
  checking: boolean;
  onRecheck: () => void;
  onSignOut: () => void;
}

export function PendingAuthorizationScreen({
  mode,
  profile,
  userEmail,
  errorMessage,
  checking,
  onRecheck,
  onSignOut,
}: PendingAuthorizationScreenProps) {
  const isBlocked = mode === 'blocked';
  const isSchemaMissing = mode === 'schema_missing';
  const isError = mode === 'error';

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-[#F4F6F9] p-4 sm:p-8">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
        {/* Cabecera institucional */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
              alt="Logo Aguas Mariel EAAAM"
              className="h-10 w-10 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
            />
            <div>
              <p className="font-display text-sm font-bold tracking-tight text-slate-900">
                EAAAM · Aguas Mariel
              </p>
              <p className="text-xs text-slate-500">Control de acceso institucional</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Cerrar sesión
          </button>
        </div>

        {/* Estado central */}
        <div className="mt-6 flex flex-col items-start gap-4">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-xl border ${
              isBlocked
                ? 'border-red-200 bg-red-50 text-red-700'
                : isSchemaMissing || isError
                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                  : 'border-blue-200 bg-blue-50 text-[#1E3A5F]'
            }`}
          >
            {isBlocked ? (
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            ) : isSchemaMissing ? (
              <Database className="h-6 w-6" aria-hidden="true" />
            ) : isError ? (
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Clock className="h-6 w-6" aria-hidden="true" />
            )}
          </div>

          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
              {isBlocked
                ? 'Acceso suspendido por el administrador'
                : isSchemaMissing
                  ? 'Configuración de seguridad pendiente en Supabase'
                  : isError
                    ? 'No se pudo verificar tu autorización'
                    : 'Cuenta en espera de autorización'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {isBlocked
                ? 'Tu usuario se encuentra bloqueado actualmente y no tiene permisos para consultar información ni operar módulos del sistema.'
                : isSchemaMissing
                  ? 'Falta ejecutar el script supabase/seguridad_usuarios_rls.sql en el SQL Editor de tu proyecto Supabase para activar la tabla de roles y la protección RLS.'
                  : isError
                    ? errorMessage || 'Ocurrió un error al consultar tu perfil de acceso en Supabase.'
                    : 'Tu sesión fue autenticada correctamente, pero tu cuenta aún está pendiente de autorización. Por seguridad, no tienes acceso a ningún módulo ni dato hasta que el administrador te asigne un rol.'}
            </p>
          </div>

          {/* Ficha de cuenta */}
          <div className="w-full rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs">
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Usuario autenticado</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 break-all">
                  {profile?.email || userEmail}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Estado de acceso</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {isBlocked
                    ? 'Bloqueado · Sin permisos'
                    : isSchemaMissing
                      ? 'Pendiente de script SQL'
                      : isError
                        ? 'Verificación fallida'
                        : 'En espera · Sin rol asignado'}
                </dd>
              </div>
              {profile?.nombreCompleto && (
                <div>
                  <dt className="text-slate-500">Nombre registrado</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">{profile.nombreCompleto}</dd>
                </div>
              )}
              {profile?.creadoEn && (
                <div>
                  <dt className="text-slate-500">Fecha de registro</dt>
                  <dd className="mt-0.5 font-mono text-slate-800">
                    {new Date(profile.creadoEn).toLocaleDateString('es-CU')}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {!isBlocked && (
            <div className="flex w-full flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
                <span>
                  {isSchemaMissing
                    ? 'Ejecuta supabase/seguridad_usuarios_rls.sql y vuelve a comprobar.'
                    : 'Solicita al administrador que autorice tu cuenta y asigne tu rol.'}
                </span>
              </div>

              <button
                type="button"
                onClick={onRecheck}
                disabled={checking}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#162B49] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {checking ? 'Verificando...' : 'Verificar autorización'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
