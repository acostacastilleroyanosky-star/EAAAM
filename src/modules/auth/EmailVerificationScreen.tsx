import { useState } from 'react';
import { CheckCircle2, Loader2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { resendVerificationEmail } from '../../services/authProfileRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';

interface EmailVerificationScreenProps {
  userEmail: string;
  onCheckVerified: () => Promise<void>;
  onSignOut: () => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function EmailVerificationScreen({
  userEmail,
  onCheckVerified,
  onSignOut,
  onNotify,
}: EmailVerificationScreenProps) {
  const [resending, setResending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);

  const handleResend = async () => {
    setResending(true);
    try {
      await resendVerificationEmail();
      setSentNotice(true);
      onNotify(
        'Correo reenviado',
        'Revisa tu bandeja de entrada y carpeta de correo no deseado.',
        'success'
      );
    } catch (err) {
      onNotify(
        'No se pudo reenviar',
        formatReadableFirebaseError(err, 'Espera un momento antes de intentarlo de nuevo.'),
        'error'
      );
    } finally {
      setResending(false);
    }
  };

  const handleCheck = async () => {
    setChecking(true);
    try {
      await onCheckVerified();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-[#F4F8FC] p-4 sm:p-6">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between gap-4 bg-[#0B4F8A] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
              alt="Logo Aguas Mariel EAAAM"
              className="h-10 w-10 rounded-xl bg-white object-contain p-0.5"
            />
            <div>
              <p className="font-display text-sm font-bold leading-tight">Aguas Mariel · EAAAM</p>
              <p className="text-[11px] text-blue-200">Verificación de correo electrónico</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Salir
          </button>
        </div>

        <div className="space-y-5 p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3FC] text-[#0B5CAD]">
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-lg font-bold text-slate-900">
                Confirma tu dirección de correo
              </h1>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                Enviamos un enlace de verificación a{' '}
                <strong className="break-all text-slate-900">{userEmail}</strong>. Abre ese enlace
                para validar tu identidad antes de enviar tu solicitud de acceso al administrador.
              </p>
            </div>
          </div>

          {sentNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>Enlace enviado nuevamente. Revisa también tu carpeta de spam.</span>
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => void handleResend()}
              disabled={resending || checking}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {resending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Reenviar correo
            </button>

            <button
              type="button"
              onClick={() => void handleCheck()}
              disabled={checking || resending}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B5CAD] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#084685] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {checking ? 'Verificando...' : 'Ya verifiqué mi correo'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
