import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  User,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import {
  changeOwnPassword,
  updateOwnDisplayName,
} from '../../services/authProfileRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import {
  CONFIGURABLE_MODULES,
  MIN_PASSWORD_LENGTH,
  evaluatePasswordStrength,
  getEffectiveModuleAccess,
  type RoleDefinitionRecord,
  type UserProfileRecord,
} from '../../types/auth';

interface UserProfileModalProps {
  open: boolean;
  profile: UserProfileRecord;
  roles: RoleDefinitionRecord[];
  activeRoleName: string;
  isPasswordProvider: boolean;
  onClose: () => void;
  onDisplayNameUpdated: (nextName: string) => void;
  onPasswordUpdated: () => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function UserProfileModal({
  open,
  profile,
  roles,
  activeRoleName,
  isPasswordProvider,
  onClose,
  onDisplayNameUpdated,
  onPasswordUpdated,
  onNotify,
}: UserProfileModalProps) {
  const [tab, setTab] = useState<'perfil' | 'seguridad'>('perfil');
  const [displayName, setDisplayName] = useState(profile.nombreCompleto);
  const [savingName, setSavingName] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDisplayName(profile.nombreCompleto);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordError(null);
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
    }
  }, [open, profile.nombreCompleto]);

  const strength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canChangePassword =
    Boolean(currentPassword) &&
    strength.valid &&
    passwordsMatch &&
    currentPassword !== newPassword &&
    !savingPassword;

  const authorizedModules = useMemo(
    () =>
      CONFIGURABLE_MODULES.map((mod) => ({
        label: mod.label,
        level: getEffectiveModuleAccess(profile, roles, mod.id),
      })).filter((item) => item.level !== 'ninguno'),
    [profile, roles]
  );

  const displayIdentifier = profile.username ? `@${profile.username}` : profile.email;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (displayName.trim().length < 2) {
      onNotify('Nombre inválido', 'Ingresa al menos 2 caracteres.', 'warning');
      return;
    }
    setSavingName(true);
    try {
      const updated = await updateOwnDisplayName(displayName);
      onDisplayNameUpdated(updated);
      onNotify('Perfil actualizado', 'Tu nombre visible se guardó correctamente.', 'success');
    } catch (err) {
      onNotify(
        'No se pudo actualizar',
        formatReadableFirebaseError(err, 'Inténtalo nuevamente.'),
        'error'
      );
    } finally {
      setSavingName(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canChangePassword) return;
    setSavingPassword(true);
    setPasswordError(null);
    try {
      await changeOwnPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onPasswordUpdated();
      onNotify(
        'Contraseña actualizada',
        'Tu nueva contraseña quedó aplicada de forma segura.',
        'success'
      );
    } catch (err) {
      const msg = formatReadableFirebaseError(
        err,
        'No se pudo cambiar la contraseña. Verifica tu clave actual.'
      );
      setPasswordError(msg);
    } finally {
      setSavingPassword(false);
    }
  };

  const strengthBarClass =
    strength.score <= 1
      ? 'bg-red-500'
      : strength.score === 2
        ? 'bg-amber-500'
        : strength.score === 3
          ? 'bg-[#1575D1]'
          : 'bg-emerald-500';

  return (
    <Modal
      open={open}
      title="Mi perfil y seguridad"
      subtitle="Administra tu nombre visible, revisa tus permisos y actualiza tu contraseña."
      onClose={onClose}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4 text-xs">
        <div className="inline-flex w-full rounded-lg border border-slate-200 bg-[#F4F8FC] p-1">
          <button
            type="button"
            onClick={() => setTab('perfil')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'perfil'
                ? 'bg-[#0B5CAD] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            Perfil
          </button>
          <button
            type="button"
            onClick={() => setTab('seguridad')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'seguridad'
                ? 'bg-[#0B5CAD] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Seguridad y contraseña
          </button>
        </div>

        {tab === 'perfil' && (
          <div className="space-y-4">
            <form onSubmit={handleSaveName} className="space-y-3">
              <div>
                <label
                  htmlFor="profile-display-name"
                  className="mb-1 block font-medium text-slate-700"
                >
                  Nombre completo
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="profile-display-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={150}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    disabled={savingName}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD] focus:outline-none disabled:bg-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={savingName || displayName.trim() === profile.nombreCompleto.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#084685] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                  >
                    {savingName && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    Guardar nombre
                  </button>
                </div>
              </div>
            </form>

            <div className="rounded-xl border border-slate-200 bg-[#F4F8FC] p-4">
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] text-slate-500">Cuenta / Correo</dt>
                  <dd className="mt-0.5 break-all font-semibold text-slate-900">
                    {displayIdentifier}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Rol asignado</dt>
                  <dd className="mt-0.5 font-semibold text-[#0B4F8A]">{activeRoleName}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Estado de la cuenta</dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Activa y autorizada
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Método de acceso</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">
                    {isPasswordProvider ? 'Usuario y contraseña' : 'Cuenta Google'}
                  </dd>
                </div>
              </dl>
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 font-semibold text-slate-800">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                Módulos autorizados ({authorizedModules.length})
              </p>
              {authorizedModules.length === 0 ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500">
                  Sin módulos adicionales asignados.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                  {authorizedModules.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between bg-white px-3 py-2"
                    >
                      <span className="font-medium text-slate-700">{item.label}</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          item.level === 'escritura'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-[#EAF3FC] text-[#0B4F8A]'
                        }`}
                      >
                        {item.level === 'escritura' ? 'Lectura y escritura' : 'Solo lectura'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'seguridad' && (
          <div className="space-y-4">
            {!isPasswordProvider ? (
              <div className="rounded-xl border border-blue-200 bg-[#EAF3FC] p-4 text-[#0B4F8A]">
                <p className="font-semibold">Inicio de sesión administrado por Google</p>
                <p className="mt-1 leading-relaxed text-slate-700">
                  Tu cuenta utiliza autenticación segura de Google, por lo que no almacenas una
                  contraseña local en esta aplicación. Para cambiar tu clave o activar verificación
                  en dos pasos, administra tu cuenta directamente desde Google.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSavePassword} className="space-y-3.5">
                {passwordError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800">
                    {passwordError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="profile-current-pass"
                    className="mb-1 block font-medium text-slate-700"
                  >
                    Contraseña actual
                  </label>
                  <div className="relative">
                    <input
                      id="profile-current-pass"
                      type={showCurrent ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      disabled={savingPassword}
                      placeholder="Confirma tu contraseña vigente"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-9 pl-3 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD] focus:outline-none disabled:bg-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrent((p) => !p)}
                      aria-label={showCurrent ? 'Ocultar contraseña actual' : 'Mostrar contraseña actual'}
                      className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showCurrent ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-new-pass"
                    className="mb-1 block font-medium text-slate-700"
                  >
                    Nueva contraseña
                  </label>
                  <div className="relative">
                    <input
                      id="profile-new-pass"
                      type={showNew ? 'text' : 'password'}
                      autoComplete="new-password"
                      minLength={MIN_PASSWORD_LENGTH}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      disabled={savingPassword}
                      placeholder={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres, letras y números`}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-9 pl-3 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD] focus:outline-none disabled:bg-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((p) => !p)}
                      aria-label={showNew ? 'Ocultar nueva contraseña' : 'Mostrar nueva contraseña'}
                      className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showNew ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>

                  {newPassword.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Seguridad:</span>
                        <span className="font-semibold text-slate-700">{strength.label}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full transition-all duration-200 ${strengthBarClass}`}
                          style={{ width: `${(strength.score / 4) * 100}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {strength.valid
                          ? 'Cumple los requisitos mínimos de seguridad.'
                          : `Usa al menos ${MIN_PASSWORD_LENGTH} caracteres combinando letras y números.`}
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="profile-confirm-pass"
                    className="mb-1 block font-medium text-slate-700"
                  >
                    Confirmar nueva contraseña
                  </label>
                  <div className="relative">
                    <input
                      id="profile-confirm-pass"
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      disabled={savingPassword}
                      placeholder="Repite la nueva contraseña"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-9 pl-3 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD] focus:outline-none disabled:bg-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((p) => !p)}
                      aria-label={showConfirm ? 'Ocultar confirmación' : 'Mostrar confirmación'}
                      className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showConfirm ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  {confirmPassword.length > 0 && !passwordsMatch && (
                    <p className="mt-1 text-[11px] font-medium text-amber-700">
                      Las contraseñas no coinciden.
                    </p>
                  )}
                  {currentPassword && newPassword && currentPassword === newPassword && (
                    <p className="mt-1 text-[11px] font-medium text-amber-700">
                      La nueva contraseña debe ser distinta a la actual.
                    </p>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={savingPassword}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cerrar
                  </button>
                  <button
                    type="submit"
                    disabled={!canChangePassword}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#084685] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                  >
                    {savingPassword && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    Actualizar contraseña
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
