import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  Loader2,
  Lock,
  LogIn,
  Mail,
  UserPlus,
} from 'lucide-react';
import { supabase } from '../../services/supabaseClient';

interface LoginScreenProps {
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function LoginScreen({ onNotify }: LoginScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setAuthMessage({
        type: 'error',
        text: 'El cliente de Supabase no está configurado en el entorno.',
      });
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setAuthMessage({
        type: 'error',
        text: 'Ingresa tu correo electrónico y contraseña.',
      });
      return;
    }

    if (mode === 'signup' && password.length < 6) {
      setAuthMessage({
        type: 'error',
        text: 'La contraseña debe tener al menos 6 caracteres.',
      });
      return;
    }

    setLoading(true);
    setAuthMessage(null);

    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          const translated =
            error.message.toLowerCase().includes('invalid login credentials')
              ? 'Correo o contraseña incorrectos.'
              : error.message.toLowerCase().includes('email not confirmed')
                ? 'Tu correo aún no ha sido confirmado. Revisa tu bandeja o confírmalo en Supabase Auth.'
                : error.message;
          setAuthMessage({ type: 'error', text: translated });
          onNotify('Acceso denegado', translated, 'error');
          return;
        }
        onNotify('Sesión iniciada', `Bienvenido al sistema, ${cleanEmail}.`, 'success');
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: fullName.trim() || cleanEmail.split('@')[0],
            },
          },
        });
        if (error) {
          setAuthMessage({ type: 'error', text: error.message });
          onNotify('No se pudo crear la cuenta', error.message, 'error');
          return;
        }
        if (data.session) {
          onNotify('Cuenta creada', `Bienvenido al sistema, ${cleanEmail}.`, 'success');
        } else {
          const msg =
            'Cuenta creada. Revisa tu correo para confirmar la dirección antes de iniciar sesión.';
          setAuthMessage({ type: 'success', text: msg });
          onNotify('Confirmación requerida', msg, 'info');
          setMode('login');
        }
      }
    } finally {
      setLoading(false);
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
              <dd className="mt-1 font-medium text-white">Supabase · PostgreSQL + Auth</dd>
            </div>
          </dl>
        </div>

        <p className="text-xs text-slate-400">
          © 2026 Empresa de Acueducto y Alcantarillado Aguas Mariel
        </p>
      </div>

      {/* Formulario de acceso */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
          <div className="mb-6">
            <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">
              {mode === 'login' ? 'Acceso al sistema' : 'Registrar cuenta institucional'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {mode === 'login'
                ? 'Ingresa tus credenciales para validar tu autorización y rol asignado.'
                : 'El primer usuario registrado obtiene acceso de Administrador; las cuentas posteriores quedan en espera de autorización.'}
            </p>
          </div>

          <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setAuthMessage(null);
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setAuthMessage(null);
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="login-fullname"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Nombre y apellidos
                </label>
                <input
                  id="login-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej. Especialista de Energía"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Correo electrónico
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  required
                  placeholder="usuario@eaaam.cu"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Contraseña
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
              </div>
            </div>

            {authMessage && (
              <div
                role="alert"
                className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                  authMessage.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-900'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {authMessage.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                ) : (
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                )}
                <p className="leading-relaxed">{authMessage.text}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162B49] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : mode === 'login' ? (
                <LogIn className="h-4 w-4" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
              {loading
                ? 'Validando...'
                : mode === 'login'
                  ? 'Ingresar al sistema'
                  : 'Registrar usuario'}
            </button>
          </form>

          <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-500">
            Autenticación protegida por Supabase Auth y políticas Row Level Security (RLS).
          </p>
        </div>
      </div>
    </div>
  );
}
