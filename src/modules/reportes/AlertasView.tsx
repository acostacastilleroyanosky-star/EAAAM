import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  Printer,
} from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState';
import { PrintHeader } from '../../components/ui/PrintHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import type { ModuleId, SubmoduleId } from '../../types/navigation';
import { downloadSafeCsv } from '../../utils/exportSanitize';
import { useSystemAlerts } from './alertsEngine';

interface AlertasViewProps {
  allowedModuleIds?: ModuleId[];
  onNavigateModule?: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

function getCardStatusTone(estado: string): 'success' | 'info' | 'warning' | 'danger' | 'neutral' {
  switch (estado) {
    case 'Activa':
      return 'success';
    case 'Reserva':
      return 'info';
    case 'Bloqueada':
      return 'warning';
    case 'Vencida':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function AlertasView({
  allowedModuleIds,
  onNavigateModule,
  onNotify,
}: AlertasViewProps) {
  const alerts = useSystemAlerts();
  const canOpenGenerales = !allowedModuleIds || allowedModuleIds.includes('generales');

  const handleExportCsv = () => {
    downloadSafeCsv(
      `eaaam_alertas_tarjetas_vencimiento_${alerts.nextMonthYear}_${String(alerts.nextMonthNumber).padStart(2, '0')}.csv`,
      [
        'Número de tarjeta',
        'Combustible',
        'Vehículo asociado',
        'Marca / Modelo',
        'Estado',
        'Fecha de vencimiento',
        'Días restantes',
        'Observaciones',
      ],
      alerts.expiringCards.map((item) => [
        item.numeroTarjeta,
        item.combustibleNombre,
        item.vehiculoMatricula,
        item.vehiculoDetalle || '—',
        item.estado,
        item.fechaVencimientoFormatted,
        item.daysRemaining,
        item.observaciones,
      ])
    );
    onNotify(
      'Alertas exportadas',
      `Se descargaron ${alerts.expiringCards.length} tarjetas próximas a vencerse en ${alerts.nextMonthLabel}.`,
      'success'
    );
  };

  return (
    <div className="space-y-5">
      <PrintHeader
        title="Alertas del Sistema"
        subtitle={`Tarjetas de combustible próximas a vencerse en ${alerts.nextMonthLabel}`}
      />

      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Alertas del sistema
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Supervisión preventiva de vencimientos y eventos operativos que requieren atención antes de{' '}
            <span className="font-semibold text-slate-700">{alerts.nextMonthLabel}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {alerts.expiringCards.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
              Exportar CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            Imprimir vista
          </button>
        </div>
      </div>

      {/* Indicadores resumen */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Total de alertas activas</span>
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
                alerts.totalCount > 0
                  ? 'border-red-200 bg-red-50 text-red-600'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-600'
              }`}
            >
              {alerts.totalCount > 0 ? (
                <Bell className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              alerts.totalCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {alerts.totalCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {alerts.totalCount > 0
              ? `${alerts.activeGroupCount} ${alerts.activeGroupCount === 1 ? 'tipo de alerta activo' : 'tipos de alertas activos'}`
              : 'Sin alertas pendientes'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Tarjetas próximas a vencer</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {alerts.expiringCards.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Vencen en {alerts.nextMonthLabel}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Período evaluado</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-100 bg-[#EAF3FC] text-[#0B5CAD]">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900">
            {alerts.nextMonthLabel}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Mes siguiente al actual (se excluyen Inactivas y Vencidas)
          </p>
        </div>
      </div>

      {/* Detalle de la alerta: Tarjetas próximas a vencerse */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                alerts.expiringCards.length > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              {alerts.expiringCards.length > 0 ? (
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Tarjetas de combustible próximas a vencerse
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {alerts.expiringCards.length > 0
                  ? `Se detectaron ${alerts.expiringCards.length} ${alerts.expiringCards.length === 1 ? 'tarjeta que vence' : 'tarjetas que vencen'} durante ${alerts.nextMonthLabel}.`
                  : `No hay tarjetas activas, en reserva o bloqueadas con vencimiento en ${alerts.nextMonthLabel}.`}
              </p>
            </div>
          </div>

          {canOpenGenerales && onNavigateModule && (
            <button
              type="button"
              onClick={() => onNavigateModule('generales', 'tarjetas')}
              className="no-print inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#084685] sm:self-center"
            >
              Ir a Tarjetas
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {alerts.expiringCards.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={CheckCircle2}
              title={`Sin vencimientos en ${alerts.nextMonthLabel}`}
              description="Todas las tarjetas vigentes tienen fecha de vencimiento fuera del próximo mes calendario o aún no tienen fecha registrada."
            />
          </div>
        ) : (
          <div className="workspace-scroll overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="px-3 py-2.5 text-center align-middle">Tarjeta</th>
                  <th className="px-3 py-2.5 text-center align-middle">Combustible</th>
                  <th className="px-3 py-2.5 text-center align-middle">Vehículo asociado</th>
                  <th className="px-3 py-2.5 text-center align-middle">Estado</th>
                  <th className="px-3 py-2.5 text-center align-middle">Fecha de vencimiento</th>
                  <th className="px-3 py-2.5 text-center align-middle">Días restantes</th>
                  <th className="px-3 py-2.5 text-center align-middle">Observaciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alerts.expiringCards.map((item) => {
                  const isUrgent = item.daysRemaining <= 15;
                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[#EAF3FC]/35"
                    >
                      <td className="px-3 py-2.5 text-center align-middle font-mono font-semibold text-slate-900">
                        {item.numeroTarjeta}
                      </td>
                      <td className="px-3 py-2.5 text-center align-middle text-slate-700">
                        {item.combustibleNombre}
                      </td>
                      <td className="px-3 py-2.5 text-center align-middle">
                        <div className="font-medium text-slate-800">{item.vehiculoMatricula}</div>
                        {item.vehiculoDetalle && (
                          <div className="text-[10.5px] text-slate-500">
                            {item.vehiculoDetalle}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center align-middle">
                        <StatusBadge tone={getCardStatusTone(item.estado)}>
                          {item.estado}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2.5 text-center align-middle font-mono font-semibold text-slate-900 tabular-nums">
                        {item.fechaVencimientoFormatted}
                      </td>
                      <td className="px-3 py-2.5 text-center align-middle">
                        <span
                          className={`font-mono text-xs font-bold tabular-nums ${
                            isUrgent ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          {item.daysRemaining === 0
                            ? 'Hoy'
                            : item.daysRemaining === 1
                              ? '1 día'
                              : `${item.daysRemaining} días`}
                        </span>
                      </td>
                      <td className="max-w-[220px] px-3 py-2.5 text-center align-middle text-[11px] text-slate-500">
                        {item.observaciones || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
