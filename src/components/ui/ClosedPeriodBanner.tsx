import { Lock } from 'lucide-react';
import {
  PERIODO_MODULO_LABELS,
  formatAccountingPeriodLabel,
  type PeriodoCerradoRecord,
  type PeriodoModuloId,
} from '../../types/periodos';

interface ClosedPeriodBannerProps {
  lockedPeriod: PeriodoCerradoRecord | null | undefined;
  moduleId?: PeriodoModuloId;
  compact?: boolean;
}

export function ClosedPeriodBanner({
  lockedPeriod,
  moduleId,
  compact = false,
}: ClosedPeriodBannerProps) {
  if (!lockedPeriod) return null;

  const periodLabel = formatAccountingPeriodLabel(lockedPeriod.id);
  const moduleLabel = moduleId ? PERIODO_MODULO_LABELS[moduleId] : null;
  const closedByLabel = lockedPeriod.cerradoPor?.trim() || 'Administrador';
  const reasonLabel = lockedPeriod.motivo?.trim();

  return (
    <div
      role="status"
      className={`no-print flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50/90 text-amber-950 ${
        compact ? 'px-3.5 py-2.5 text-xs' : 'px-4 py-3 text-xs'
      }`}
    >
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-amber-100 text-amber-800">
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-semibold text-amber-950">
            Período contable cerrado: {periodLabel} ({lockedPeriod.id})
          </span>
          {moduleLabel && (
            <span className="rounded border border-amber-300 bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
              {moduleLabel}
            </span>
          )}
        </div>
        <p className="text-[11px] leading-relaxed text-amber-900/90">
          Las creaciones, ediciones y eliminaciones de este mes están bloqueadas por{' '}
          <strong className="font-semibold">{closedByLabel}</strong>.
          {reasonLabel ? ` Motivo: "${reasonLabel}".` : ''}{' '}
          Si se requiere ajuste, un administrador debe reabrir el período en{' '}
          <span className="font-semibold">Usuarios y Roles → Períodos contables</span>.
        </p>
      </div>
    </div>
  );
}
