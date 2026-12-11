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
        <div className="flex items-center gap-4">
          <img
            src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
            alt="Logo Aguas Mariel EAAAM"
            className="h-20 w-20 shrink-0 rounded-xl bg-white object-contain p-1 shadow-sm sm:h-24 sm:w-24"
          />
          <h1 className="font-display text-2xl font-bold leading-tight tracking-tight text-white [text-wrap:balance] sm:text-3xl">
            Empresa de Acueducto y Alcantarillado Aguas Mariel
          </h1>
        </div>

        <div className="my-8 w-full max-w-[540px] lg:my-auto">
          <style>{`
            .eaa-hero {
              display: flex;
              justify-content: center;
              align-items: center;
              width: 100%;
              margin: 8px 0 36px;
            }
            .eaa-hero svg {
              display: block;
              width: 100%;
              max-width: 540px;
              height: auto;
              max-height: min(340px, 40vh);
              overflow: visible;
              font-family: inherit;
            }
            .eaa-hero .eaa-label {
              font-size: 12px;
              font-weight: 500;
              fill: rgba(255, 255, 255, .78);
            }
            .eaa-hero .eaa-node > rect {
              fill: rgba(255, 255, 255, .07);
              stroke: rgba(255, 255, 255, .22);
              stroke-width: 1;
            }
            .eaa-hero .eaa-icon {
              fill: none;
              stroke: #fff;
              stroke-width: 1.75;
              stroke-linecap: round;
              stroke-linejoin: round;
              opacity: .92;
            }
            .eaa-hero .eaa-icon-core { stroke-width: 1.2; }
            .eaa-hero .eaa-link {
              stroke: rgba(255, 255, 255, .18);
              stroke-width: 1.2;
            }
            .eaa-hero .eaa-core-ring {
              fill: none;
              stroke: rgba(74, 222, 128, .35);
              stroke-width: 1;
              transform-box: fill-box;
              transform-origin: center;
              animation: eaa-breathe 4s ease-in-out infinite;
            }
            @keyframes eaa-breathe {
              0%, 100% { transform: scale(1); opacity: .9; }
              50% { transform: scale(1.07); opacity: .3; }
            }
            @media (prefers-reduced-motion: reduce) {
              .eaa-hero .eaa-pulse { display: none; }
              .eaa-hero .eaa-core-ring { animation: none; }
            }
            @media (max-width: 480px) {
              .eaa-hero .eaa-label { font-size: 14px; }
            }
            @media (max-height: 620px) {
              .eaa-hero { display: none; }
            }
          `}</style>

          <div className="eaa-hero">
            <svg viewBox="0 0 520 300" role="img" aria-labelledby="eaa-hero-title">
              <title id="eaa-hero-title">
                Plataforma central que integra catálogos, combustible, electricidad, grupo electrógeno, distribuciones y reportes
              </title>

              <defs>
                <pattern id="eaa-dots" width="16" height="16" patternUnits="userSpaceOnUse">
                  <circle cx="1" cy="1" r="1" fill="rgba(255,255,255,.13)" />
                </pattern>
                <radialGradient id="eaa-fade" cx="50%" cy="50%" r="55%">
                  <stop offset="0" stopColor="#fff" stopOpacity="1" />
                  <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </radialGradient>
                <mask id="eaa-mask">
                  <rect width="520" height="300" fill="url(#eaa-fade)" />
                </mask>
                <radialGradient id="eaa-glow" cx="50%" cy="50%" r="50%">
                  <stop offset="0" stopColor="#4ade80" stopOpacity=".26" />
                  <stop offset="1" stopColor="#4ade80" stopOpacity="0" />
                </radialGradient>
              </defs>

              <rect width="520" height="300" fill="url(#eaa-dots)" mask="url(#eaa-mask)" />
              <ellipse
                cx="260"
                cy="150"
                rx="195"
                ry="112"
                fill="none"
                stroke="rgba(255,255,255,.10)"
                strokeDasharray="2 6"
              />
              <circle cx="260" cy="150" r="95" fill="url(#eaa-glow)" />

              <g className="eaa-link">
                <line x1="93" y1="150" x2="214" y2="150" />
                <line x1="165.8" y1="80.9" x2="222.9" y2="122.8" />
                <line x1="354.2" y1="80.9" x2="297.1" y2="122.8" />
                <line x1="427" y1="150" x2="306" y2="150" />
                <line x1="354.2" y1="219.1" x2="297.1" y2="177.2" />
                <line x1="165.8" y1="219.1" x2="222.9" y2="177.2" />
              </g>

              <g className="eaa-pulse" fill="#4ade80">
                <circle r="3" opacity="0">
                  <animateMotion
                    dur="4s"
                    begin="0s"
                    repeatCount="indefinite"
                    calcMode="linear"
                    keyPoints="0;1;1"
                    keyTimes="0;.75;1"
                    path="M93 150 L214 150"
                  />
                  <animate
                    attributeName="opacity"
                    dur="4s"
                    begin="0s"
                    repeatCount="indefinite"
                    values="0;1;1;0;0"
                    keyTimes="0;.1;.65;.75;1"
                  />
                </circle>
                <circle r="3" opacity="0">
                  <animateMotion
                    dur="4s"
                    begin=".7s"
                    repeatCount="indefinite"
                    calcMode="linear"
                    keyPoints="0;1;1"
                    keyTimes="0;.45;1"
                    path="M165.8 80.9 L222.9 122.8"
                  />
                  <animate
                    attributeName="opacity"
                    dur="4s"
                    begin=".7s"
                    repeatCount="indefinite"
                    values="0;1;1;0;0"
                    keyTimes="0;.1;.37;.45;1"
                  />
                </circle>
                <circle r="3" opacity="0">
                  <animateMotion
                    dur="4s"
                    begin="1.4s"
                    repeatCount="indefinite"
                    calcMode="linear"
                    keyPoints="0;1;1"
                    keyTimes="0;.45;1"
                    path="M354.2 80.9 L297.1 122.8"
                  />
                  <animate
                    attributeName="opacity"
                    dur="4s"
                    begin="1.4s"
                    repeatCount="indefinite"
                    values="0;1;1;0;0"
                    keyTimes="0;.1;.37;.45;1"
                  />
                </circle>
                <circle r="3" opacity="0">
                  <animateMotion
                    dur="4s"
                    begin="2s"
                    repeatCount="indefinite"
                    calcMode="linear"
                    keyPoints="0;1;1"
                    keyTimes="0;.75;1"
                    path="M427 150 L306 150"
                  />
                  <animate
                    attributeName="opacity"
                    dur="4s"
                    begin="2s"
                    repeatCount="indefinite"
                    values="0;1;1;0;0"
                    keyTimes="0;.1;.65;.75;1"
                  />
                </circle>
                <circle r="3" opacity="0">
                  <animateMotion
                    dur="4s"
                    begin="2.7s"
                    repeatCount="indefinite"
                    calcMode="linear"
                    keyPoints="0;1;1"
                    keyTimes="0;.45;1"
                    path="M354.2 219.1 L297.1 177.2"
                  />
                  <animate
                    attributeName="opacity"
                    dur="4s"
                    begin="2.7s"
                    repeatCount="indefinite"
                    values="0;1;1;0;0"
                    keyTimes="0;.1;.37;.45;1"
                  />
                </circle>
                <circle r="3" opacity="0">
                  <animateMotion
                    dur="4s"
                    begin="3.3s"
                    repeatCount="indefinite"
                    calcMode="linear"
                    keyPoints="0;1;1"
                    keyTimes="0;.45;1"
                    path="M165.8 219.1 L222.9 177.2"
                  />
                  <animate
                    attributeName="opacity"
                    dur="4s"
                    begin="3.3s"
                    repeatCount="indefinite"
                    values="0;1;1;0;0"
                    keyTimes="0;.1;.37;.45;1"
                  />
                </circle>
              </g>

              <circle className="eaa-core-ring" cx="260" cy="150" r="58" />
              <circle
                cx="260"
                cy="150"
                r="44"
                fill="rgba(74,222,128,.10)"
                stroke="rgba(74,222,128,.6)"
                strokeWidth="1.5"
              />
              <g className="eaa-icon eaa-icon-core" transform="translate(239 129.9) scale(1.75)">
                <path d="M3.34 19a10 10 0 1 1 17.32 0" />
                <path d="m12 14 4-4" stroke="#4ade80" />
                <circle cx="12" cy="14" r="1.3" fill="#4ade80" stroke="none" />
              </g>

              <g className="eaa-node">
                <rect x="42" y="127" width="46" height="46" rx="12" />
                <g className="eaa-icon" transform="translate(53 138)">
                  <ellipse cx="12" cy="5" rx="9" ry="3" />
                  <path d="M3 5v14a9 3 0 0 0 18 0V5" />
                  <path d="M3 12a9 3 0 0 0 18 0" />
                </g>
                <text className="eaa-label" x="65" y="192" textAnchor="middle">
                  Catálogos
                </text>
              </g>

              <g className="eaa-node">
                <rect x="117" y="39" width="46" height="46" rx="12" />
                <g className="eaa-icon" transform="translate(128 50)">
                  <line x1="3" y1="22" x2="15" y2="22" />
                  <line x1="4" y1="9" x2="14" y2="9" />
                  <path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18" />
                  <path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.83a2 2 0 0 0-.59-1.42L18 5" />
                </g>
                <text className="eaa-label" x="140" y="28" textAnchor="middle">
                  Combustible
                </text>
              </g>

              <g className="eaa-node">
                <rect x="357" y="39" width="46" height="46" rx="12" />
                <g className="eaa-icon" transform="translate(368 50)">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </g>
                <text className="eaa-label" x="380" y="28" textAnchor="middle">
                  Electricidad
                </text>
              </g>

              <g className="eaa-node">
                <rect x="432" y="127" width="46" height="46" rx="12" />
                <g className="eaa-icon" transform="translate(443 138)">
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <path d="M13 8 10 12h4l-3 4" />
                  <path d="M6 19v2M18 19v2" />
                </g>
                <text className="eaa-label" x="455" y="192" textAnchor="middle">
                  Grupo electrógeno
                </text>
              </g>

              <g className="eaa-node">
                <rect x="357" y="215" width="46" height="46" rx="12" />
                <g className="eaa-icon" transform="translate(368 226)">
                  <rect x="9" y="2" width="6" height="6" rx="1" />
                  <rect x="2" y="16" width="6" height="6" rx="1" />
                  <rect x="16" y="16" width="6" height="6" rx="1" />
                  <path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" />
                  <path d="M12 12V8" />
                </g>
                <text className="eaa-label" x="380" y="280" textAnchor="middle">
                  Distribuciones
                </text>
              </g>

              <g className="eaa-node">
                <rect x="117" y="215" width="46" height="46" rx="12" />
                <g className="eaa-icon" transform="translate(128 226)">
                  <path d="M3 3v18h18" />
                  <path d="M18 17V9" />
                  <path d="M13 17V5" />
                  <path d="M8 17v-3" />
                </g>
                <text className="eaa-label" x="140" y="280" textAnchor="middle">
                  Reportes
                </text>
              </g>
            </svg>
          </div>

          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4ADE80]">
            <Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Plataforma unificada para el control de portadores energéticos
          </p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
            Gestión centralizada de catálogos maestros, combustible, servicios eléctricos, grupo
            electrógeno, distribuciones y reportes operativos.
          </p>
        </div>

        <div className="border-t border-white/10 pt-6">
          <p className="text-xs text-slate-400">
            © 2026 Empresa de Acueducto y Alcantarillado Aguas Mariel
          </p>
        </div>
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
