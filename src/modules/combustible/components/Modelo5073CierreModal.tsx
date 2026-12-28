import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Lock,
  LockOpen,
  ShieldAlert,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  MODELO_5073_ACUMULADO_ANTERIOR_FILAS,
  MODELO_5073_SALDOS_ANTERIORES_FIELDS,
  type Modelo5073AcumuladoFila,
  type Modelo5073SaldoAnteriorKey,
} from './modelo5073Config';

export interface Modelo5073CierreModalProps {
  open: boolean;
  mode: 'close' | 'reopen';
  isAdmin: boolean;
  year: number;
  monthLabel: string;
  nextYear: number;
  nextMonthLabel: string;
  nextMonthClosed: boolean;
  col14Values: Partial<Record<Modelo5073AcumuladoFila, number | null>>;
  existingAcumValues: Partial<Record<Modelo5073AcumuladoFila, number | null>>;
  saldosCierreValues: Partial<Record<Modelo5073SaldoAnteriorKey, number | null>>;
  existingNextSaldos: Partial<Record<Modelo5073SaldoAnteriorKey, number | null>>;
  saving: boolean;
  onClose: () => void;
  onConfirmClose: () => Promise<void>;
  onConfirmReopen: () => Promise<void>;
}

function formatOptNum(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '—';
}

export function Modelo5073CierreModal({
  open,
  mode,
  isAdmin,
  year,
  monthLabel,
  nextYear,
  nextMonthLabel,
  nextMonthClosed,
  col14Values,
  existingAcumValues,
  saldosCierreValues,
  existingNextSaldos,
  saving,
  onClose,
  onConfirmClose,
  onConfirmReopen,
}: Modelo5073CierreModalProps) {
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (open) setConfirmed(false);
  }, [open, mode, year, monthLabel]);

  const acumRowsToSave = MODELO_5073_ACUMULADO_ANTERIOR_FILAS.filter(
    (r) => typeof col14Values[r.fila] === 'number' && Number.isFinite(col14Values[r.fila])
  );
  const saldosToSave = MODELO_5073_SALDOS_ANTERIORES_FIELDS.filter(
    (f) =>
      typeof saldosCierreValues[f.key] === 'number' &&
      Number.isFinite(saldosCierreValues[f.key])
  );

  const hasOverwrites =
    MODELO_5073_ACUMULADO_ANTERIOR_FILAS.some(
      (r) =>
        typeof col14Values[r.fila] === 'number' &&
        typeof existingAcumValues[r.fila] === 'number' &&
        Math.abs((col14Values[r.fila] as number) - (existingAcumValues[r.fila] as number)) > 0.0001
    ) ||
    MODELO_5073_SALDOS_ANTERIORES_FIELDS.some(
      (f) =>
        typeof saldosCierreValues[f.key] === 'number' &&
        typeof existingNextSaldos[f.key] === 'number' &&
        Math.abs(
          (saldosCierreValues[f.key] as number) - (existingNextSaldos[f.key] as number)
        ) > 0.0001
    );

  const hasNegativeValues =
    MODELO_5073_ACUMULADO_ANTERIOR_FILAS.some(
      (r) => typeof col14Values[r.fila] === 'number' && (col14Values[r.fila] as number) < 0
    ) ||
    MODELO_5073_SALDOS_ANTERIORES_FIELDS.some(
      (f) =>
        typeof saldosCierreValues[f.key] === 'number' &&
        (saldosCierreValues[f.key] as number) < 0
    );

  const blockedByNextMonthLock = nextMonthClosed && !isAdmin && saldosToSave.length > 0;
  const canConfirmClose = confirmed && !saving && !hasNegativeValues && !blockedByNextMonthLock;

  if (mode === 'reopen') {
    return (
      <Modal
        open={open}
        title={`Reabrir ${monthLabel} ${year}`}
        subtitle="Acción exclusiva de administrador · Desbloquea el período para edición"
        onClose={onClose}
        maxWidthClass="max-w-lg"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving || !isAdmin}
              onClick={() => void onConfirmReopen()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {saving ? 'Reabriendo...' : `Reabrir ${monthLabel} ${year}`}
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs text-slate-700">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                Se quitará el candado visual y de seguridad de {monthLabel} {year}.
              </p>
              <p className="text-[11px] leading-relaxed text-amber-800">
                Los usuarios con permiso de escritura podrán modificar nuevamente la fecha de
                entrega y volver a cerrar este período. Los valores históricos ya guardados en{' '}
                <strong>Datos históricos</strong> se conservarán hasta que el mes vuelva a cerrarse.
              </p>
            </div>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      title={`Cerrar mes: ${monthLabel} ${year}`}
      subtitle="Revisa los valores que se guardarán en Datos históricos antes de bloquear el período"
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            Se guardarán <strong>{acumRowsToSave.length}</strong> filas de acumulado y{' '}
            <strong>{saldosToSave.length}</strong> saldos de cierre.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canConfirmClose}
              onClick={() => void onConfirmClose()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {saving ? 'Cerrando mes...' : 'Confirmar y cerrar mes'}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Aviso principal */}
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">
              Al cerrar {monthLabel} {year} se establecerá un candado de seguridad.
            </p>
            <p className="text-[11px] leading-relaxed text-amber-800">
              Una vez confirmado, este período quedará marcado como <strong>Mes cerrado</strong> y
              solo un <strong>administrador</strong> podrá revertirlo. Las celdas sin dato en el
              modelo no sobrescribirán valores ya guardados.
            </p>
          </div>
        </div>

        {hasNegativeValues && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Existen valores negativos en las celdas a guardar. Verifica los saldos y consumos
              antes de cerrar el mes (los históricos requieren valores mayores o iguales a 0).
            </p>
          </div>
        )}

        {blockedByNextMonthLock && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              El período siguiente (<strong>{nextMonthLabel} {nextYear}</strong>) ya se encuentra
              cerrado. Solicita a un administrador que lo reabra antes de actualizar sus saldos
              iniciales.
            </p>
          </div>
        )}

        {hasOverwrites && !hasNegativeValues && !blockedByNextMonthLock && (
          <div className="rounded-xl border border-blue-200 bg-[#EAF3FC]/70 px-3.5 py-2 text-[11px] text-[#0B4F8A]">
            Atención: algunos registros de <strong>Datos históricos</strong> ya tienen valores para
            este cierre y serán reemplazados por los datos actuales mostrados abajo.
          </div>
        )}

        {/* Tabla 1: Acumulado por mes (Columna 14) */}
        <div className="space-y-1.5">
          <h3 className="text-xs font-semibold text-slate-900">
            1. Acumulado por mes — Columna 14 → {monthLabel} {year}
          </h3>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-semibold text-slate-700">
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    Fila
                  </th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    Producto
                  </th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    U.M.
                  </th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    Col. 14 actual
                  </th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    Actual en históricos
                  </th>
                  <th className="border-b border-slate-200 px-2.5 py-2 text-center align-middle">
                    Acción
                  </th>
                </tr>
              </thead>
              <tbody>
                {MODELO_5073_ACUMULADO_ANTERIOR_FILAS.map((row) => {
                  const nextVal = col14Values[row.fila];
                  const prevVal = existingAcumValues[row.fila];
                  const hasNext = typeof nextVal === 'number' && Number.isFinite(nextVal);
                  const hasPrev = typeof prevVal === 'number' && Number.isFinite(prevVal);
                  const isNeg = hasNext && nextVal < 0;
                  const isReplace = hasNext && hasPrev && Math.abs(nextVal - prevVal) > 0.0001;
                  const isUnchanged = hasNext && hasPrev && !isReplace;

                  return (
                    <tr key={row.fila} className="hover:bg-slate-50/70">
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle font-mono font-semibold text-slate-900">
                        {row.fila}
                      </td>
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle text-[11px] text-slate-800">
                        {row.producto}
                      </td>
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle text-[11px] text-slate-600">
                        {row.um}
                      </td>
                      <td
                        className={`border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle font-mono ${
                          isNeg
                            ? 'font-semibold text-red-700'
                            : hasNext
                              ? 'font-semibold text-[#0B4F8A]'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatOptNum(nextVal)}
                      </td>
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle font-mono text-slate-600">
                        {formatOptNum(prevVal)}
                      </td>
                      <td className="border-b border-slate-200 px-2.5 py-1.5 text-center align-middle text-[11px] font-medium">
                        {isNeg ? (
                          <span className="text-red-700">Valor negativo</span>
                        ) : !hasNext ? (
                          <span className="text-slate-500">
                            Sin dato en Col. 14 · se conserva actual
                          </span>
                        ) : isReplace ? (
                          <span className="text-amber-700">
                            Reemplazará: {prevVal.toFixed(2)} → {nextVal.toFixed(2)}
                          </span>
                        ) : isUnchanged ? (
                          <span className="text-slate-600">Sin cambios</span>
                        ) : (
                          <span className="text-emerald-700">Se guardará</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Tabla 2: Saldos de cierre -> Base inicial del próximo mes */}
        <div className="space-y-1.5">
          <h3 className="text-xs font-semibold text-slate-900">
            2. Saldos de cierre → base inicial para {nextMonthLabel} {nextYear}
          </h3>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-semibold text-slate-700">
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    Fila
                  </th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    Producto
                  </th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    Columna
                  </th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    Valor actual
                  </th>
                  <th className="border-b border-r border-slate-200 px-2.5 py-2 text-center align-middle">
                    Base en {nextMonthLabel}
                  </th>
                  <th className="border-b border-slate-200 px-2.5 py-2 text-center align-middle">
                    Acción
                  </th>
                </tr>
              </thead>
              <tbody>
                {MODELO_5073_SALDOS_ANTERIORES_FIELDS.map((field) => {
                  const nextVal = saldosCierreValues[field.key];
                  const prevVal = existingNextSaldos[field.key];
                  const hasNext = typeof nextVal === 'number' && Number.isFinite(nextVal);
                  const hasPrev = typeof prevVal === 'number' && Number.isFinite(prevVal);
                  const isNeg = hasNext && nextVal < 0;
                  const isReplace = hasNext && hasPrev && Math.abs(nextVal - prevVal) > 0.0001;
                  const isUnchanged = hasNext && hasPrev && !isReplace;

                  return (
                    <tr key={field.key} className="hover:bg-slate-50/70">
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle font-mono font-semibold text-slate-900">
                        {field.fila}
                      </td>
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle text-[11px] text-slate-800">
                        {field.producto}
                      </td>
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle text-[11px] text-slate-700">
                        Col. {field.columna} · {field.columnaLabel}
                      </td>
                      <td
                        className={`border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle font-mono ${
                          isNeg
                            ? 'font-semibold text-red-700'
                            : hasNext
                              ? 'font-semibold text-[#0B4F8A]'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatOptNum(nextVal)}
                      </td>
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-center align-middle font-mono text-slate-600">
                        {formatOptNum(prevVal)}
                      </td>
                      <td className="border-b border-slate-200 px-2.5 py-1.5 text-center align-middle text-[11px] font-medium">
                        {isNeg ? (
                          <span className="text-red-700">Valor negativo</span>
                        ) : !hasNext ? (
                          <span className="text-slate-500">
                            Sin dato · se conserva actual
                          </span>
                        ) : isReplace ? (
                          <span className="text-amber-700">
                            Reemplazará: {prevVal.toFixed(2)} → {nextVal.toFixed(2)}
                          </span>
                        ) : isUnchanged ? (
                          <span className="text-slate-600">Sin cambios</span>
                        ) : (
                          <span className="text-emerald-700">Se guardará</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Confirmación obligatoria */}
        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-800">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={saving}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
          />
          <span>
            Confirmo que los datos de <strong>{monthLabel} {year}</strong> son definitivos y deseo
            cerrar el mes.
          </span>
        </label>
      </div>
    </Modal>
  );
}
