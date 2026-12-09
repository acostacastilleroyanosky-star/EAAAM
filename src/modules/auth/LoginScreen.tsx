import { useState, type FormEvent } from 'react';
import { signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import {
  AlertCircle,
  Droplets,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import { resolveLoginIdentifierToEmail } from '../../services/authProfileRepository';
import { auth, googleProvider } from '../../services/firebaseClient';

interface LoginScreenProps {
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function LoginScreen({ onNotify }: LoginScreenProps) {
  const [googleLoading, setGoogleLoading] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const busy = googleLoading || passwordLoading;

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setAuthError(null);

    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const email = cred.user.email ?? 'usuario';
      onNotify('Sesión iniciada', `Bienvenido al sistema, ${email}.`, 'success');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
      let message =
        err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión con Google.';

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        message = 'Se cerró la ventana de autenticación antes de completar el acceso.';
      } else if (code === 'auth/popup-blocked') {
        message =
          'El navegador bloqueó la ventana emergente de Google. Permite ventanas emergentes e inténtalo nuevamente.';
      } else if (code === 'auth/unauthorized-domain') {
        message =
          'Este dominio aún no está autorizado en Firebase Authentication (Settings → Authorized domains).';
      }

      setAuthError(message);
      onNotify('No se pudo iniciar sesión', message, 'error');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handlePasswordSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    let authEmail = '';
    try {
      authEmail = resolveLoginIdentifierToEmail(identifier).authEmail;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ingresa un usuario o correo válido.';
      setAuthError(msg);
      return;
    }

    if (!password) {
      setAuthError('Ingresa tu contraseña para continuar.');
      return;
    }

    setPasswordLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, authEmail, password);
      const label = cred.user.displayName || identifier.trim();
      onNotify('Sesión iniciada', `Bienvenido al sistema, ${label}.`, 'success');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
      let message = 'Usuario o contraseña incorrectos.';

      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        code === 'auth/invalid-email'
      ) {
        message = 'Usuario o contraseña incorrectos.';
      } else if (code === 'auth/user-disabled') {
        message = 'Esta cuenta fue deshabilitada por el administrador.';
      } else if (code === 'auth/too-many-requests') {
        message = 'Demasiados intentos fallidos. Espera unos minutos e inténtalo nuevamente.';
      } else if (code === 'auth/operation-not-allowed') {
        message =
          'El inicio con usuario y contraseña aún no está activado en Firebase Console (Authentication → Sign-in method → Email/Password).';
      }

      setAuthError(message);
      onNotify('Acceso denegado', message, 'error');
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#F4F6F9] lg:flex-row">
      {/* Panel lateral institucional */}
      <div className="flex flex-col justify-between bg-[#162B49] px-8 py-10 text-white lg:w-[44%] lg:px-12 lg:py-14">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
            alt="Logo Aguas Mariel EAAAM"
            className="h-10 w-10 rounded-lg bg-white object-contain p-0.5 shadow-sm"
          />
          <div>
            <p className="font-display text-sm font-bold tracking-tight text-white">EAAAM</p>
            <p className="text-xs text-slate-300">Aguas Mariel</p>
          </div>
        </div>

        <div className="my-10 max-w-md lg:my-0">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4ADE80]">
            <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
            Sistema de Gestión Administrativa y Operativa
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight text-white [text-wrap:balance]">
            Empresa de Acueducto y Alcantarillado Aguas Mariel
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Plataforma unificada para el control de portadores energéticos, catálogos maestros,
            servicios eléctricos, grupo electrógeno, distribuciones y reportes operativos.
          </p>

          <dl className="mt-8 grid grid-cols-2 gap-4 border-t border-white/10 pt-6 text-xs">
            <div>
              <dt className="text-slate-400">Arquitectura</dt>
              <dd className="mt-1 font-medium text-white">Módulos integrados</dd>
            </div>
            <div>
              <dt className="text-slate-400">Persistencia y acceso</dt>
              <dd className="mt-1 font-medium text-white">Firebase · Firestore + Auth</dd>
            </div>
          </dl>
        </div>

        <p className="text-xs text-slate-400">
          © 2026 Empresa de Acueducto y Alcantarillado Aguas Mariel
        </p>
      </div>

      {/* Tarjeta de acceso dual: Usuario/Contraseña + Google */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
          <div className="mb-5">
            <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">
              Acceso al sistema
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Inicia sesión con tu usuario y contraseña asignados o con tu cuenta de Google.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <p className="leading-relaxed">{authError}</p>
            </div>
          )}

          {/* Acceso con usuario y contraseña */}
          <form onSubmit={(e) => void handlePasswordSignIn(e)} className="space-y-3.5" noValidate>
            <div>
              <label
                htmlFor="login-identifier"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Usuario o correo
              </label>
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                disabled={busy}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Ej. operador1 o usuario@eaaam.cu"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none disabled:bg-slate-50"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={busy}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-9 pl-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none disabled:bg-slate-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162B49] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              {passwordLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              )}
              {passwordLoading ? 'Verificando credenciales...' : 'Entrar con usuario y contraseña'}
            </button>
          </form>

          {/* Separador */}
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-medium text-slate-400">o continúa con</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          {/* Acceso con Google */}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogleSignIn()}
            className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {googleLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogIn className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
            )}
            {googleLoading ? 'Conectando con Google...' : 'Continuar con Google'}
          </button>

          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-[11px] text-slate-600">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
              <p className="leading-relaxed">
                Las cuentas de usuario y contraseña son creadas y autorizadas por el administrador en{' '}
                <strong className="text-slate-900">Usuarios y Roles</strong>. Los accesos con Google
                nuevos quedan en espera de autorización.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
