import { useMemo, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { completeFirstLoginPasswordChange } from '../../services/authProfileRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import {
  MIN_PASSWORD_LENGTH,
  evaluatePasswordStrength,
  type UserProfileRecord,
} from '../../types/auth';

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
  const strength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const doPasswordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canSubmit = strength.valid && doPasswordsMatch && !saving;

  const strengthBarClass =
    strength.score <= 1
      ? 'bg-red-500'
      : strength.score === 2
        ? 'bg-amber-500'
        : strength.score === 3
          ? 'bg-[#1575D1]'
          : 'bg-emerald-500';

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#062D52]/70 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Banner superior institucional */}
        <div className="border-b border-slate-100 bg-[#0B4F8A] px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-200">
                Seguridad de cuenta · EAAAM
              </p>
              <h2 id="force-password-title" className="font-display text-lg font-bold">
                Cambio obligatorio de contraseña
              </h2>
            </div>
          </div>
        </div>

        {/* Contenido del formulario */}
        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="rounded-xl border border-blue-100 bg-[#EAF3FC] p-3.5 text-xs text-[#0B4F8A]">
            <p className="font-medium">
              Hola, <span className="font-semibold">{profile.nombreCompleto || displayUser}</span>.
            </p>
            <p className="mt-1 leading-relaxed text-slate-700">
              Por ser tu <strong>primer inicio de sesión</strong> con clave provisional asignada,
              debes definir una nueva contraseña personal y confidencial.
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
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
                minLength={MIN_PASSWORD_LENGTH}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres, letras y números`}
                autoComplete="new-password"
                disabled={saving}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder-slate-400 focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD] focus:outline-hidden disabled:bg-slate-100"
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
            <div className="mt-2 space-y-1">
              {newPassword.length > 0 && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full transition-all duration-200 ${strengthBarClass}`}
                    style={{ width: `${(strength.score / 4) * 100}%` }}
                  />
                </div>
              )}
              <div className="flex items-center gap-1.5 text-[11px]">
                {strength.valid ? (
                  <span className="flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Seguridad {strength.label.toLowerCase()} · Requisitos cumplidos
                  </span>
                ) : (
                  <span className="text-slate-500">
                    Mínimo {MIN_PASSWORD_LENGTH} caracteres combinando letras y números.
                  </span>
                )}
              </div>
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
                minLength={MIN_PASSWORD_LENGTH}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite la contraseña"
                autoComplete="new-password"
                disabled={saving}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder-slate-400 focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD] focus:outline-hidden disabled:bg-slate-100"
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
                  <span className="flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Las contraseñas coinciden
                  </span>
                ) : (
                  <span className="font-medium text-amber-700">
                    Las contraseñas no coinciden todavía
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Acciones */}
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-between">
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
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B5CAD] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#084685] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Guardando...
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
