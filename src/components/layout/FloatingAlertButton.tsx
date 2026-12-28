import { Bell } from 'lucide-react';
import { useSystemAlerts } from '../../modules/reportes/alertsEngine';

interface FloatingAlertButtonProps {
  visible: boolean;
  onOpenAlerts: () => void;
}

export function FloatingAlertButton({
  visible,
  onOpenAlerts,
}: FloatingAlertButtonProps) {
  const alerts = useSystemAlerts();

  if (!visible || alerts.totalCount <= 0) return null;

  const badgeText = alerts.totalCount > 99 ? '99+' : String(alerts.totalCount);
  const label =
    alerts.totalCount === 1
      ? `1 alerta activa: 1 tarjeta próxima a vencerse en ${alerts.nextMonthLabel}. Clic para ver detalle.`
      : `${alerts.totalCount} alertas activas: ${alerts.expiringCards.length} tarjetas próximas a vencerse en ${alerts.nextMonthLabel}. Clic para ver detalle.`;

  return (
    <button
      type="button"
      onClick={onOpenAlerts}
      title={label}
      aria-label={label}
      className="no-print group fixed right-5 bottom-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white shadow-lg ring-4 ring-red-600/20 transition-all duration-150 hover:scale-105 hover:bg-red-700 hover:ring-red-600/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
    >
      <Bell
        className="h-5 w-5 transition-transform duration-150 group-hover:-rotate-12"
        aria-hidden="true"
      />
      <span className="absolute -top-1.5 -right-1.5 flex h-6 min-w-[24px] items-center justify-center rounded-full border-2 border-white bg-amber-400 px-1 font-mono text-[11px] font-bold leading-none text-slate-900 shadow-sm tabular-nums">
        {badgeText}
      </span>
    </button>
  );
}
