import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { completeFirstLoginPasswordChange } from '../../services/authProfileRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import type { UserProfileRecord } from '../../types/auth';

interface ForcePasswordChangeModalProps {
  profile: UserProfileRecord;
  userEmail: string;
  onPasswordChanged: () => void;
  onSignOut: () => void;
}

export function ForcePasswordChangeModal({
  profile,
  userEmail,
  onPasswordChanged,
  onSignOut,
}: ForcePasswordChangeModalProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const displayUser = profile.username ? `@${profile.username}` : profile.email || userEmail;
  const isLengthValid = newPassword.length >= 6;
  const doPasswordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canSubmit = isLengthValid && doPasswordsMatch && !saving;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSaving(true);
    setErrorMsg(null);

    try {
      await completeFirstLoginPasswordChange(newPassword);
      onPasswordChanged();
    } catch (err) {
      setErrorMsg(
        formatReadableFirebaseError(
          err,
          'No se pudo actualizar la contraseña. Verifica que cumpla con los requisitos mínimos e inténtalo nuevamente.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="force-password-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Banner superior institucional */}
        <div className="border-b border-slate-100 bg-linear-to-r from-[#1E3A5F] to-[#2B4C7E] px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white backdrop-blur-xs">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold tracking-wide uppercase text-blue-200">
                Seguridad de cuenta · EAAAM
              </p>
              <h2 id="force-password-title" className="font-display text-lg font-bold">
                Cambio obligatorio de contraseña
              </h2>
            </div>
          </div>
        </div>

        {/* Contenido del formulario */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-blue-900">
            <p className="font-medium">
              Hola, <span className="font-semibold">{profile.nombreCompleto || displayUser}</span>.
            </p>
            <p className="mt-1 leading-relaxed text-blue-800">
              Por ser tu <strong>primer inicio de sesión</strong> con clave provisional asignada,
              debes definir una nueva contraseña personal y confidencial. Esta quedará actualizada
              directamente en Firebase Authentication para tus próximos accesos.
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" aria-hidden="true" />
              <div className="leading-relaxed">{errorMsg}</div>
            </div>
          )}

          {/* Campo: Nueva Contraseña */}
          <div>
            <label
              htmlFor="new-password"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
            >
              Nueva contraseña
            </label>
            <div className="relative mt-1">
              <input
                id="new-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                autoComplete="new-password"
                disabled={saving}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder-slate-400 focus:border-[#1E3A5F] focus:ring-1 focus:ring-[#1E3A5F] focus:outline-hidden disabled:bg-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600"
                tabIndex={-1}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
              {isLengthValid ? (
                <span className="flex items-center gap-1 text-emerald-700 font-medium">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Longitud válida (al menos 6 caracteres)
                </span>
              ) : (
                <span className="text-slate-500">
                  Debe tener 6 o más caracteres.
                </span>
              )}
            </div>
          </div>

          {/* Campo: Confirmar Contraseña */}
          <div>
            <label
              htmlFor="confirm-password"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
            >
              Confirmar nueva contraseña
            </label>
            <div className="relative mt-1">
              <input
                id="confirm-password"
                type={showConfirm ? 'text' : 'password'}
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite la contraseña"
                autoComplete="new-password"
                disabled={saving}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder-slate-400 focus:border-[#1E3A5F] focus:ring-1 focus:ring-[#1E3A5F] focus:outline-hidden disabled:bg-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600"
                tabIndex={-1}
                aria-label={showConfirm ? 'Ocultar confirmación' : 'Ver confirmación'}
              >
                {showConfirm ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {confirmPassword.length > 0 && (
              <div className="mt-1.5 text-[11px]">
                {doPasswordsMatch ? (
                  <span className="flex items-center gap-1 text-emerald-700 font-medium">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Las contraseñas coinciden
                  </span>
                ) : (
                  <span className="text-amber-700 font-medium">
                    Las contraseñas no coinciden todavía
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Acciones */}
          <div className="pt-2 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={onSignOut}
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Cerrar sesión
            </button>

            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#162B49] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Guardando en Firebase...
                </>
              ) : (
                'Guardar nueva contraseña e ingresar'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
