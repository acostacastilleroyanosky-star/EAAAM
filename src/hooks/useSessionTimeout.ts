import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';

interface UseSessionTimeoutOptions {
  user: User | null;
  timeoutMinutes: number;
  warningLeadSeconds?: number;
  onTimeout: () => void;
}

interface UseSessionTimeoutResult {
  warningOpen: boolean;
  secondsRemaining: number;
  extendSession: () => void;
}

/**
 * Controla la expiración por inactividad y verifica la vigencia del token de sesión
 * al reactivar la pestaña del navegador.
 */
export function useSessionTimeout({
  user,
  timeoutMinutes,
  warningLeadSeconds = 120,
  onTimeout,
}: UseSessionTimeoutOptions): UseSessionTimeoutResult {
  const safeTimeoutMs = Math.max(15, Math.min(480, Math.round(timeoutMinutes || 60))) * 60_000;
  const warningMs = Math.min(warningLeadSeconds * 1000, Math.floor(safeTimeoutMs / 3));

  const lastActivityRef = useRef<number>(Date.now());
  const timedOutRef = useRef<boolean>(false);
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  const [warningOpen, setWarningOpen] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(warningLeadSeconds);

  const extendSession = useCallback(() => {
    lastActivityRef.current = Date.now();
    timedOutRef.current = false;
    setWarningOpen(false);
    setSecondsRemaining(warningLeadSeconds);
  }, [warningLeadSeconds]);

  useEffect(() => {
    if (!user) {
      setWarningOpen(false);
      timedOutRef.current = false;
      return;
    }

    lastActivityRef.current = Date.now();
    timedOutRef.current = false;

    let throttleTimer: number | null = null;
    const markActivity = () => {
      if (warningOpen) return;
      if (throttleTimer !== null) return;
      lastActivityRef.current = Date.now();
      throttleTimer = window.setTimeout(() => {
        throttleTimer = null;
      }, 15_000);
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    events.forEach((evt) => window.addEventListener(evt, markActivity, { passive: true }));

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - lastActivityRef.current;
        if (elapsed >= safeTimeoutMs && !timedOutRef.current) {
          timedOutRef.current = true;
          setWarningOpen(false);
          onTimeoutRef.current();
          return;
        }
        // Renovar silenciosamente el token de Firebase si sigue vigente
        void user.getIdTokenResult(false).catch(() => {
          if (!timedOutRef.current) {
            timedOutRef.current = true;
            onTimeoutRef.current();
          }
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const remainingMs = safeTimeoutMs - elapsed;

      if (remainingMs <= 0) {
        if (!timedOutRef.current) {
          timedOutRef.current = true;
          setWarningOpen(false);
          onTimeoutRef.current();
        }
        return;
      }

      if (remainingMs <= warningMs) {
        setWarningOpen(true);
        setSecondsRemaining(Math.max(1, Math.ceil(remainingMs / 1000)));
      } else if (warningOpen) {
        setWarningOpen(false);
      }
    }, 1_000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, markActivity));
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
      if (throttleTimer !== null) {
        window.clearTimeout(throttleTimer);
      }
    };
  }, [safeTimeoutMs, user, warningMs, warningOpen]);

  return { warningOpen, secondsRemaining, extendSession };
}
