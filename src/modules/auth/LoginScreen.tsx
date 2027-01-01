import { useEffect, useState, type FormEvent } from 'react';
import { signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import {
  fetchAuthPublicSettings,
  requestPasswordResetEmail,
  resolveLoginIdentifierToEmail,
  selfRegisterWithEmail,
} from '../../services/authProfileRepository';
import { checkAuthAttemptGuard, requestResetNotice } from '../../services/authSecurityClient';
import { auth, googleProvider } from '../../services/firebaseClient';
import {
  DEFAULT_AUTH_PUBLIC_SETTINGS,
  MIN_PASSWORD_LENGTH,
  evaluatePasswordStrength,
  type AuthPublicSettings,
} from '../../types/auth';

type AuthMode = 'login' | 'register' | 'forgot';

const REMEMBERED_USER_KEY = 'eaaam_remembered_identifier';

interface LoginScreenProps {
  expiredNotice?: boolean;
  onClearExpiredNotice?: () => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function LoginScreen({
  expiredNotice = false,
  onClearExpiredNotice,
  onNotify,
}: LoginScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [authSettings, setAuthSettings] = useState<AuthPublicSettings>(
    DEFAULT_AUTH_PUBLIC_SETTINGS
  );
  const [illustrationFailed, setIllustrationFailed] = useState(false);

  const [googleLoading, setGoogleLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [identifier, setIdentifier] = useState(() => {
    try {
      return window.localStorage.getItem(REMEMBERED_USER_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [rememberIdentifier, setRememberIdentifier] = useState(() => {
    try {
      return Boolean(window.localStorage.getItem(REMEMBERED_USER_KEY));
    } catch {
      return false;
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registro
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Recuperación de contraseña
  const [resetEmail, setResetEmail] = useState('');
  const [resetSentMsg, setResetSentMsg] = useState<string | null>(null);

  const [authError, setAuthError] = useState<string | null>(null);
  const [infoModal, setInfoModal] = useState<'terms' | 'support' | null>(null);

  useEffect(() => {
    let active = true;
    void fetchAuthPublicSettings({ force: true }).then((settings) => {
      if (!active) return;
      setAuthSettings(settings);
      if (!settings.allowSelfRegistration) {
        setMode((prev) => (prev === 'register' ? 'login' : prev));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const busy = googleLoading || submitting;
  const regStrength = evaluatePasswordStrength(regPassword);

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === 'register' && !authSettings.allowSelfRegistration) {
      setMode('login');
      setAuthError('El registro público está deshabilitado por el administrador.');
      return;
    }
    setMode(nextMode);
    setAuthError(null);
    setResetSentMsg(null);
    onClearExpiredNotice?.();
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setAuthError(null);
    onClearExpiredNotice?.();

    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const email = cred.user.email ?? 'usuario';
      onNotify('Sesión iniciada', `Bienvenido al sistema, ${email}.`, 'success');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
      let message = 'No se pudo completar el inicio de sesión con Google.';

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
    onClearExpiredNotice?.();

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

    setSubmitting(true);
    try {
      const guard = await checkAuthAttemptGuard('login', identifier);
      if (!guard.allowed) {
        setAuthError(guard.error || 'Demasiados intentos. Espera unos minutos.');
        return;
      }

      const cred = await signInWithEmailAndPassword(auth, authEmail, password);

      try {
        if (rememberIdentifier) {
          window.localStorage.setItem(REMEMBERED_USER_KEY, identifier.trim());
        } else {
          window.localStorage.removeItem(REMEMBERED_USER_KEY);
        }
      } catch {
        // Ignorar si el navegador restringe localStorage
      }

      const label = cred.user.displayName || identifier.trim();
      onNotify('Sesión iniciada', `Bienvenido al sistema, ${label}.`, 'success');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
      let message = 'Usuario o contraseña incorrectos.';

      if (code === 'auth/user-disabled') {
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
      setSubmitting(false);
    }
  };

  const handleSelfRegister = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!authSettings.allowSelfRegistration) {
      setAuthError('El registro público está deshabilitado por el administrador.');
      return;
    }
    if (regName.trim().length < 2) {
      setAuthError('Ingresa tu nombre completo (mínimo 2 caracteres).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail.trim())) {
      setAuthError('Ingresa un correo electrónico válido.');
      return;
    }
    if (regPassword.length < MIN_PASSWORD_LENGTH) {
      setAuthError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (regPassword !== regConfirm) {
      setAuthError('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      const guard = await checkAuthAttemptGuard('register', regEmail);
      if (!guard.allowed) {
        setAuthError(guard.error || 'Demasiados intentos de registro. Espera unos minutos.');
        return;
      }

      await selfRegisterWithEmail({
        email: regEmail,
        password: regPassword,
        nombreCompleto: regName,
      });

      onNotify(
        'Cuenta creada',
        'Revisa tu correo electrónico para confirmar tu cuenta. Luego quedará en espera de autorización del administrador.',
        'success'
      );
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
      let message =
        err instanceof Error ? err.message : 'No se pudo completar el registro.';
      if (code === 'auth/email-already-in-use') {
        message =
          'No se pudo crear la cuenta con ese correo. Si ya tienes acceso, inicia sesión o solicita recuperar tu contraseña.';
      } else if (code === 'auth/weak-password') {
        message = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
      } else if (code === 'auth/operation-not-allowed') {
        message = 'El registro con correo aún no está activado en Firebase Console.';
      }
      setAuthError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setResetSentMsg(null);

    const cleanEmail = resetEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthError('Ingresa un correo electrónico válido.');
      return;
    }

    setSubmitting(true);
    try {
      const notice = await requestResetNotice(cleanEmail);
      if (!notice.ok) {
        setAuthError(notice.message);
        return;
      }

      await requestPasswordResetEmail(cleanEmail);
      // Siempre mostrar el mismo mensaje neutro para no revelar si el correo existe
      setResetSentMsg(notice.message);
    } catch {
      setResetSentMsg(
        'Si el correo electrónico está registrado en el sistema, recibirás un enlace para restablecer tu contraseña en los próximos minutos.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-white lg:flex-row">
      {/* Columna izquierda: formulario limpio corporativo */}
      <div className="flex flex-1 flex-col justify-between bg-white px-6 py-8 sm:px-10 lg:w-[44%] lg:max-w-[560px] lg:flex-none lg:px-12 lg:py-10">
        {/* Marca institucional */}
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
            alt="Logo Aguas Mariel EAAAM"
            className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-0.5"
          />
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold text-[#0B4F8A]">
              EAAAM
            </p>
            <p className="truncate text-[11px] font-medium text-slate-500">
              Aguas Mariel · Gestión Empresarial
            </p>
          </div>
        </div>

        {/* Bloque central de acceso */}
        <div className="mx-auto my-8 w-full max-w-[360px]">
          {mode === 'login' && (
            <>
              <div className="mb-6 text-center">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Accede a tu cuenta
                </h1>
                <p className="mt-1.5 text-xs text-slate-500">
                  Ingresa tus credenciales institucionales para continuar
                </p>
              </div>

              {expiredNotice && (
                <div
                  role="status"
                  className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <p>Tu sesión expiró por inactividad. Inicia sesión nuevamente para continuar.</p>
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <p className="leading-relaxed">{authError}</p>
                </div>
              )}

              <form onSubmit={(e) => void handlePasswordSignIn(e)} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="mb-1.5 block text-xs font-medium text-[#0B5CAD]"
                  >
                    Usuario o correo electrónico
                  </label>
                  <input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    disabled={busy}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="usuario@eaaam.cu o nombre de usuario"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#1575D1] focus:ring-2 focus:ring-[#1575D1]/15 focus:outline-none disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="login-password"
                      className="text-xs font-medium text-[#0B5CAD]"
                    >
                      Contraseña
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] font-medium text-[#1575D1] hover:text-[#0B4F8A] hover:underline"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      disabled={busy}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-10 pl-3.5 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#1575D1] focus:ring-2 focus:ring-[#1575D1]/15 focus:outline-none disabled:bg-slate-50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
                  <input
                    type="checkbox"
                    checked={rememberIdentifier}
                    onChange={(e) => setRememberIdentifier(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0B5CAD]"
                  />
                  <span>Recordar usuario</span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#084685] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#1575D1]"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>{submitting ? 'Verificando acceso...' : 'Iniciar sesión'}</span>
                  {!submitting && <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </form>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-medium text-slate-400">o continúa con</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleSignIn()}
                className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#1575D1]"
              >
                {googleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#0B5CAD]" aria-hidden="true" />
                ) : (
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3.01h3.88c2.27-2.09 3.58-5.17 3.58-8.84z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4.01-3.1z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.1C6.23 6.88 8.88 4.77 12 4.77z"
                    />
                  </svg>
                )}
                <span>{googleLoading ? 'Conectando...' : 'Continuar con Google'}</span>
              </button>

              {authSettings.allowSelfRegistration && (
                <p className="mt-5 text-center text-xs text-slate-600">
                  ¿Primera vez en la plataforma?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="inline-flex items-center gap-0.5 font-semibold text-[#0B5CAD] hover:text-[#083D6D] hover:underline"
                  >
                    Regístrate
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </p>
              )}
            </>
          )}

          {mode === 'register' && (
            <>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="mb-4 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0B4F8A]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Volver al inicio de sesión
              </button>

              <div className="mb-5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Crear cuenta
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  Deberás verificar tu correo electrónico y esperar aprobación del administrador.
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <p>{authError}</p>
                </div>
              )}

              <form onSubmit={(e) => void handleSelfRegister(e)} className="space-y-3.5" noValidate>
                <div>
                  <label htmlFor="reg-name" className="mb-1 block text-xs font-medium text-[#0B5CAD]">
                    Nombre completo
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    disabled={busy}
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Nombre y apellidos"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1575D1] focus:ring-2 focus:ring-[#1575D1]/15 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="reg-email" className="mb-1 block text-xs font-medium text-[#0B5CAD]">
                    Correo electrónico
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    disabled={busy}
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="nombre@empresa.cu"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1575D1] focus:ring-2 focus:ring-[#1575D1]/15 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="reg-password" className="mb-1 block text-xs font-medium text-[#0B5CAD]">
                    Contraseña
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showRegPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      disabled={busy}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres`}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1575D1] focus:ring-2 focus:ring-[#1575D1]/15 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((p) => !p)}
                      aria-label={showRegPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {regPassword.length > 0 && (
                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">
                        Seguridad: <strong className="text-slate-800">{regStrength.label}</strong>
                      </span>
                      <span className="text-slate-400">
                        {regStrength.checks.length ? '8+ car.' : 'Falta largo'} ·{' '}
                        {regStrength.checks.number ? 'Número ok' : 'Incluye número'}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-confirm" className="mb-1 block text-xs font-medium text-[#0B5CAD]">
                    Confirmar contraseña
                  </label>
                  <input
                    id="reg-confirm"
                    type="password"
                    autoComplete="new-password"
                    disabled={busy}
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                    placeholder="Repite la contraseña"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1575D1] focus:ring-2 focus:ring-[#1575D1]/15 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B5CAD] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#084685] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{submitting ? 'Registrando solicitud...' : 'Solicitar cuenta'}</span>
                </button>
              </form>
            </>
          )}

          {mode === 'forgot' && (
            <>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="mb-4 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0B4F8A]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Volver al inicio de sesión
              </button>

              <div className="mb-5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Recuperar contraseña
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Ingresa tu correo electrónico y te enviaremos instrucciones para restablecer tu clave.
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <p>{authError}</p>
                </div>
              )}

              {resetSentMsg ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <p className="leading-relaxed">{resetSentMsg}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full rounded-lg bg-[#0B5CAD] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#084685]"
                  >
                    Regresar a iniciar sesión
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleForgotPassword(e)} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="reset-email"
                      className="mb-1.5 block text-xs font-medium text-[#0B5CAD]"
                    >
                      Correo electrónico registrado
                    </label>
                    <input
                      id="reset-email"
                      type="email"
                      autoComplete="email"
                      disabled={busy}
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="nombre@empresa.cu"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1575D1] focus:ring-2 focus:ring-[#1575D1]/15 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B5CAD] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#084685] disabled:opacity-60"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Mail className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{submitting ? 'Enviando solicitud...' : 'Enviar enlace de recuperación'}</span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>

        {/* Pie legal y soporte */}
        <div className="flex flex-wrap items-center justify-center gap-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
          <button
            type="button"
            onClick={() => setInfoModal('terms')}
            className="inline-flex items-center gap-1.5 transition-colors hover:text-[#0B4F8A]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#1575D1]" aria-hidden="true" />
            <span>Términos de uso</span>
          </button>
          <button
            type="button"
            onClick={() => setInfoModal('support')}
            className="inline-flex items-center gap-1.5 transition-colors hover:text-[#0B4F8A]"
          >
            <HelpCircle className="h-3.5 w-3.5 text-[#1575D1]" aria-hidden="true" />
            <span>Soporte</span>
          </button>
        </div>
      </div>

      {/* Columna derecha: lienzo suave celeste con ilustración isométrica empresarial */}
      <div className="relative hidden flex-1 flex-col items-center justify-center bg-[#F3F8FE] px-10 py-12 lg:flex">
        <div className="mx-auto flex w-full max-w-[600px] flex-col items-center text-center">
          {illustrationFailed ? (
            <div className="flex h-[340px] w-full flex-col items-center justify-center rounded-2xl border border-[#D5E6F7] bg-white/70 p-8">
              <ShieldCheck className="h-16 w-16 text-[#1575D1]" aria-hidden="true" />
              <p className="mt-4 font-display text-lg font-bold text-[#0B4F8A]">
                Plataforma Segura EAAAM
              </p>
            </div>
          ) : (
            <img
              src="/src/assets/images/login_enterprise_hub_1798093716806.jpg"
              alt="Ilustración empresarial de seguridad y control centralizado EAAAM"
              referrerPolicy="no-referrer"
              onError={() => setIllustrationFailed(true)}
              className="w-full max-w-[540px] rounded-2xl object-contain mix-blend-multiply"
            />
          )}

          <h2 className="mt-6 font-display text-xl font-bold tracking-tight text-[#0B4F8A] [text-wrap:balance]">
            Empresa de Acueducto y Alcantarillado Aguas Mariel
          </h2>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-600">
            Control centralizado y seguro de catálogos, combustible, distribuciones, electricidad, grupo electrógeno y reportes operativos.
          </p>
        </div>

        <p className="absolute right-8 bottom-6 text-[11px] text-slate-400">
          © 2026 EAAAM Aguas Mariel
        </p>
      </div>

      <Modal
        open={infoModal !== null}
        title={infoModal === 'terms' ? 'Política de acceso y seguridad' : 'Soporte técnico'}
        subtitle="Empresa de Acueducto y Alcantarillado Aguas Mariel"
        onClose={() => setInfoModal(null)}
        footer={
          <button
            type="button"
            onClick={() => setInfoModal(null)}
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685]"
          >
            Cerrar
          </button>
        }
      >
        {infoModal === 'terms' ? (
          <div className="space-y-2.5 text-xs leading-relaxed text-slate-600">
            <p>
              El acceso a esta plataforma está restringido a personal autorizado de EAAAM. Todas las operaciones son registradas y validadas conforme al rol y los permisos asignados.
            </p>
            <p>
              Las contraseñas se cifran con hash seguro en Firebase Authentication y nunca se almacenan en texto plano ni se exponen al navegador.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 text-xs leading-relaxed text-slate-600">
            <p>
              Contacto institucional: <strong className="text-slate-900">{authSettings.supportContact}</strong>
            </p>
            <p>
              Si tu cuenta interna usa nombre de usuario sin correo electrónico y olvidaste tu clave, solicita al Administrador un restablecimiento desde <strong>Usuarios y Roles</strong>.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
