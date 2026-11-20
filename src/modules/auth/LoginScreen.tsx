import { useState, type FormEvent } from 'react';
import { ArrowRight, Database, Droplets, Lock, Mail, ShieldCheck } from 'lucide-react';
import type { UserSessionInfo } from '../../types/navigation';

interface LoginScreenProps {
  onEnterPreview: (session: UserSessionInfo) => void;
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

export function LoginScreen({ onEnterPreview, onNotify }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authAlert, setAuthAlert] = useState<string | null>(null);

  const handleCredentialSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAuthAlert(
      'La autenticación real con Supabase Auth aún no está conectada en esta etapa. Usa "Ingresar al entorno visual" para revisar la estructura general.'
    );
    onNotify(
      'Autenticación pendiente',
      'No hay conexión activa con Supabase Auth; no se simulan inicios de sesión reales.',
      'warning'
    );
  };

  const handleVisualPreview = () => {
    const cleanEmail = email.trim() || 'exploracion@eaaam.cu';
    onEnterPreview({
      email: cleanEmail,
      displayName: 'Modo Exploración Visual',
      roleLabel: 'Etapa 1 · Estructura base',
      authMode: 'preview_visual',
    });
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#F4F6F9] lg:flex-row">
      {/* Panel lateral institucional */}
      <div className="flex flex-col justify-between bg-[#162B49] px-8 py-10 text-white lg:w-[44%] lg:px-12 lg:py-14">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#16A34A]/20 text-[#4ADE80]">
            <Droplets className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="font-display text-sm font-bold tracking-tight text-white">EAAAM</p>
            <p className="text-xs text-slate-300">Aguas Mariel</p>
          </div>
        </div>

        <div className="my-10 max-w-md lg:my-0">
          <p className="text-xs font-medium text-[#4ADE80]">
            Sistema de Gestión Administrativa y Operativa
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight text-white [text-wrap:balance]">
            Empresa de Acueducto y Alcantarillado Aguas Mariel
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Plataforma unificada para el control de portadores energéticos, catálogos maestros,
            servicios eléctricos, gestión de agua, transporte y reportes operativos.
          </p>

          <dl className="mt-8 grid grid-cols-2 gap-4 border-t border-white/10 pt-6 text-xs">
            <div>
              <dt className="text-slate-400">Arquitectura</dt>
              <dd className="mt-1 font-medium text-white">7 módulos integrados</dd>
            </div>
            <div>
              <dt className="text-slate-400">Persistencia prevista</dt>
              <dd className="mt-1 font-medium text-white">Supabase · PostgreSQL</dd>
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
              Acceso al sistema
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Ingresa tus credenciales institucionales o accede al entorno visual de la Etapa 1.
            </p>
          </div>

          <form onSubmit={handleCredentialSubmit} className="space-y-4">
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
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
              </div>
            </div>

            {authAlert && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
              >
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <p className="leading-relaxed">{authAlert}</p>
              </div>
            )}

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <ShieldCheck className="h-4 w-4 text-slate-500" aria-hidden="true" />
              Validar con Supabase (pendiente)
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-medium text-slate-400">Etapa 1 · Interfaz base</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleVisualPreview}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162B49] focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            Ingresar al entorno visual
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500">
            El acceso real por roles y políticas RLS se habilitará al conectar Supabase Auth.
          </p>
        </div>
      </div>
    </div>
  );
}
