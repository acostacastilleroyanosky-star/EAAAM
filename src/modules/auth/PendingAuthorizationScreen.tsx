import {
  AlertTriangle,
  Building2,
  Clock,
  ExternalLink,
  LogOut,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { UserProfileRecord } from '../../types/auth';

interface PendingAuthorizationScreenProps {
  mode: 'pending' | 'blocked' | 'error';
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
  const isError = mode === 'error';
  const isPending = mode === 'pending';

  const authMethodLabel =
    profile?.authMethod === 'google'
      ? 'Cuenta Google Institucional'
      : profile?.authMethod === 'password'
        ? 'Usuario y Contraseña'
        : userEmail.includes('@')
          ? 'Cuenta Google / Correo'
          : 'Usuario Institucional';

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-slate-100 p-4 sm:p-6 lg:p-8">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Cabecera institucional con gradiente corporativo */}
        <div className="border-b border-slate-100 bg-[#1E3A5F] px-6 py-5 text-white">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <img
                src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
                alt="Logo Aguas Mariel EAAAM"
                className="h-11 w-11 rounded-xl border border-white/20 bg-white object-contain p-0.5 shadow-xs"
              />
              <div>
                <p className="font-display text-sm font-bold tracking-tight text-white">
                  Empresa de Acueducto y Alcantarillado
                </p>
                <p className="text-xs font-semibold tracking-wider uppercase text-blue-200">
                  Aguas Mariel · EAAAM
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>

        {/* Cuerpo principal */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Tarjeta de estado y mensaje */}
          <div className="flex items-start gap-4">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${
                isBlocked
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : isError
                    ? 'border-amber-200 bg-amber-50 text-amber-700'
                    : 'border-blue-200 bg-blue-50 text-[#1E3A5F]'
              }`}
            >
              {isBlocked ? (
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              ) : isError ? (
                <AlertTriangle className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Clock className="h-6 w-6" aria-hidden="true" />
              )}
            </div>

            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-xs font-medium ${
                    isBlocked
                      ? 'bg-red-100 text-red-800'
                      : isError
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-amber-100 text-amber-900 border border-amber-300'
                  }`}
                >
                  {isBlocked
                    ? 'Acceso suspendido'
                    : isError
                      ? 'Error de verificación'
                      : 'En espera de aprobación'}
                </span>
                <span className="text-xs text-slate-400">· Gobernanza de seguridad</span>
              </div>

              <h1 className="mt-2 font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                {isBlocked
                  ? 'Acceso institucional temporalmente suspendido'
                  : isError
                    ? 'No se pudo verificar la autorización de su cuenta'
                    : 'Su cuenta está en espera de aprobación por un administrador'}
              </h1>

              <div className="mt-3 text-xs sm:text-sm leading-relaxed text-slate-600 space-y-2">
                {isBlocked ? (
                  <p>
                    Su usuario se encuentra actualmente bloqueado por la administración central. Por
                    razones de seguridad, se ha restringido el acceso a las bitácoras, módulos y
                    registros operativos. Por favor, comuníquese con el responsable del sistema para
                    revisar su situación.
                  </p>
                ) : isError ? (
                  <p>
                    {errorMessage ||
                      'Ocurrió una eventualidad al consultar su perfil institucional en Firebase Firestore. Puede intentar verificar nuevamente la conexión.'}
                  </p>
                ) : (
                  <>
                    <p>
                      Su cuenta institucional ha sido <strong>autenticada y registrada satisfactoriamente</strong> en el sistema de gestión de portadores energéticos de la{' '}
                      <strong>Empresa de Acueducto y Alcantarillado Aguas Mariel (EAAAM)</strong>.
                    </p>
                    <p>
                      Por estrictas normas de seguridad, trazabilidad y control de los portadores energéticos, el acceso a los módulos, bitácoras y registros requiere que un <strong>Administrador del Sistema</strong> verifique su identidad y le asigne el rol y los permisos operativos correspondientes.
                    </p>
                    <p className="text-slate-500 text-xs">
                      Su registro se encuentra en lista de espera. Una vez autorizado por la administración, su acceso quedará habilitado de forma inmediata sin necesidad de registrarse nuevamente.
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Ficha técnica de la cuenta */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4.5 text-xs">
            <h2 className="font-semibold text-slate-800 uppercase tracking-wider text-[11px] mb-3 flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-[#1E3A5F]" aria-hidden="true" />
              Detalles del Registro Institucional
            </h2>

            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Identificador / Correo</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 break-all">
                  {profile?.email || userEmail}
                </dd>
              </div>

              <div>
                <dt className="text-slate-500">Método de autenticación</dt>
                <dd className="mt-0.5 font-medium text-slate-800">
                  {authMethodLabel}
                </dd>
              </div>

              <div>
                <dt className="text-slate-500">Estado en base de datos</dt>
                <dd className="mt-0.5 font-semibold text-amber-800">
                  {isBlocked
                    ? 'Bloqueado (Sin permisos)'
                    : isError
                      ? 'Verificación pendiente'
                      : 'Pendiente de activación'}
                </dd>
              </div>

              <div>
                <dt className="text-slate-500">Privilegios asignados</dt>
                <dd className="mt-0.5 font-semibold text-slate-700">
                  Ninguno (Acceso restringido)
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
                  <dt className="text-slate-500">Fecha de solicitud</dt>
                  <dd className="mt-0.5 font-mono text-slate-800">
                    {new Date(profile.creadoEn).toLocaleString('es-CU', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* Barra de acción institucional */}
          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Building2 className="h-4 w-4 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
              <span>EAAAM · Aguas Mariel</span>
            </div>

            <button
              type="button"
              onClick={onRecheck}
              disabled={checking}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#162B49] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {checking ? 'Comprobando aprobación...' : 'Comprobar estado de aprobación'}
            </button>
          </div>
        </div>

        {/* Pie de pantalla institucional */}
        <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-3 text-center text-[11px] text-slate-500">
          Si requiere habilitación inmediata para su jornada operativa, notifique al Administrador del Sistema de EAAAM.
        </div>
      </div>
    </div>
  );
}
