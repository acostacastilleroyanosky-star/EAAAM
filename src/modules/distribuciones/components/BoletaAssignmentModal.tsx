import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Calendar, Fuel, Receipt, Trash2 } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import type {
  BoletaAsignacionLinea,
  BoletaAsignacionRecord,
} from '../../../services/boletaAsignacionRepository';
import { getApplicableFuelPrice, round2 } from '../../../services/combustibleEngine';
import { SPANISH_MONTHS } from '../../../services/distribucionesEngine';
import type { CombustibleRecord } from '../../../types/generales';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';

interface FuelDraftRow {
  rowKey: string;
  combustibleId: string;
  cantidad: string;
}

interface BoletaAssignmentModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialRecord: BoletaAsignacionRecord | null;
  existingRecords: BoletaAsignacionRecord[];
  combustibles: CombustibleRecord[];
  currentUserLabel: string;
  onClose: () => void;
  onSave: (record: BoletaAsignacionRecord) => Promise<void> | void;
}

let rowCounter = 1;
function createEmptyRow(): FuelDraftRow {
  rowCounter += 1;
  return {
    rowKey: `boleta-row-${Date.now()}-${rowCounter}`,
    combustibleId: '',
    cantidad: '',
  };
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function BoletaAssignmentModal({
  open,
  mode,
  initialRecord,
  existingRecords,
  combustibles,
  currentUserLabel,
  onClose,
  onSave,
}: BoletaAssignmentModalProps) {
  const [fecha, setFecha] = useState(getTodayIso);
  const [numeroBoleta, setNumeroBoleta] = useState('');
  const [rows, setRows] = useState<FuelDraftRow[]>([createEmptyRow(), createEmptyRow()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const maxAllowedRows = Math.max(2, Math.min(20, combustibles.length || 2));

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSubmitting(false);
    submittingRef.current = false;

    if (mode === 'edit' && initialRecord) {
      setFecha(initialRecord.fecha || getTodayIso());
      setNumeroBoleta(initialRecord.numeroBoleta || '');
      const seededRows: FuelDraftRow[] = initialRecord.lineas.map((l) => ({
        rowKey: createEmptyRow().rowKey,
        combustibleId: l.combustibleId,
        cantidad: String(l.cantidadLitros),
      }));
      // Garantizar al menos 2 filas y una fila vacía adicional si quedan combustibles disponibles
      if (seededRows.length < maxAllowedRows) {
        seededRows.push(createEmptyRow());
      }
      while (seededRows.length < 2) {
        seededRows.push(createEmptyRow());
      }
      setRows(seededRows);
      return;
    }

    setFecha(getTodayIso());
    setNumeroBoleta('');
    setRows([createEmptyRow(), createEmptyRow()]);
  }, [open, mode, initialRecord, maxAllowedRows]);

  const parsedDate = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      return { valid: false, year: 0, month: 0, monthName: '' };
    }
    const year = Number(fecha.slice(0, 4));
    const month = Number(fecha.slice(5, 7));
    if (month < 1 || month > 12 || year < 2000 || year > 2100) {
      return { valid: false, year: 0, month: 0, monthName: '' };
    }
    return {
      valid: true,
      year,
      month,
      monthName: SPANISH_MONTHS[month - 1] ?? '',
    };
  }, [fecha]);

  const fuelById = useMemo(
    () => new Map(combustibles.map((c) => [c.id, c])),
    [combustibles]
  );

  // Calcula precio vigente e importe equivalente para cada fila en vivo según la fecha seleccionada
  const computedRows = useMemo(() => {
    const refDate = parsedDate.valid ? fecha : getTodayIso();
    return rows.map((row) => {
      const fuel = row.combustibleId ? fuelById.get(row.combustibleId) : undefined;
      const priceInfo = getApplicableFuelPrice(fuel, refDate);
      const qtyNum = row.cantidad.trim() === '' ? NaN : Number(row.cantidad);
      const validQty = Number.isFinite(qtyNum) && qtyNum > 0;
      const importe =
        fuel && validQty && priceInfo.precio > 0
          ? round2(qtyNum * priceInfo.precio)
          : 0;
      return {
        ...row,
        fuel,
        priceInfo,
        qtyNum,
        validQty,
        importe,
      };
    });
  }, [rows, fuelById, fecha, parsedDate.valid]);

  const totals = useMemo(() => {
    let litros = 0;
    let cup = 0;
    let filledCount = 0;
    for (const r of computedRows) {
      if (r.combustibleId && r.validQty) {
        litros = round2(litros + r.qtyNum);
        cup = round2(cup + r.importe);
        filledCount += 1;
      }
    }
    return { litros, cup, filledCount };
  }, [computedRows]);

  const ensureTrailingEmptyRow = (nextRows: FuelDraftRow[]): FuelDraftRow[] => {
    if (nextRows.length >= maxAllowedRows) return nextRows;
    const last = nextRows[nextRows.length - 1];
    const lastHasData =
      last && (last.combustibleId.trim() !== '' || last.cantidad.trim() !== '');
    if (lastHasData) {
      return [...nextRows, createEmptyRow()];
    }
    return nextRows;
  };

  const handleRowChange = (
    rowKey: string,
    field: 'combustibleId' | 'cantidad',
    value: string
  ) => {
    setRows((prev) => {
      const updated = prev.map((r) =>
        r.rowKey === rowKey ? { ...r, [field]: value } : r
      );
      return ensureTrailingEmptyRow(updated);
    });
    setErrors((prev) => {
      if (!prev[rowKey] && !prev.lineas) return prev;
      const copy = { ...prev };
      delete copy[rowKey];
      delete copy.lineas;
      return copy;
    });
  };

  const handleRemoveRow = (rowKey: string) => {
    setRows((prev) => {
      // Si hay <= 2 filas, limpiar la fila para conservar los 2 espacios iniciales visibles
      if (prev.length <= 2) {
        return prev.map((r) =>
          r.rowKey === rowKey ? { ...r, combustibleId: '', cantidad: '' } : r
        );
      }
      const filtered = prev.filter((r) => r.rowKey !== rowKey);
      return ensureTrailingEmptyRow(filtered);
    });
    setErrors((prev) => {
      if (!prev[rowKey]) return prev;
      const copy = { ...prev };
      delete copy[rowKey];
      return copy;
    });
  };

  const selectedFuelIds = useMemo(
    () => new Set(rows.map((r) => r.combustibleId).filter(Boolean)),
    [rows]
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const nextErrors: Record<string, string> = {};

    if (!parsedDate.valid) {
      nextErrors.fecha = 'Selecciona una fecha válida.';
    }

    const cleanBoleta = numeroBoleta.trim();
    if (!cleanBoleta) {
      nextErrors.numeroBoleta = 'Ingresa el número de boleta.';
    } else if (cleanBoleta.length > 80) {
      nextErrors.numeroBoleta = 'El No. Boleta no puede superar los 80 caracteres.';
    } else {
      const duplicate = existingRecords.some(
        (rec) =>
          rec.id !== initialRecord?.id &&
          rec.numeroBoleta.trim().toLowerCase() === cleanBoleta.toLowerCase()
      );
      if (duplicate) {
        nextErrors.numeroBoleta = `Ya existe una asignación registrada con el No. Boleta "${cleanBoleta}".`;
      }
    }

    const seenFuels = new Set<string>();
    const validLineas: BoletaAsignacionLinea[] = [];

    for (const r of computedRows) {
      const hasFuel = r.combustibleId.trim() !== '';
      const hasQty = r.cantidad.trim() !== '';

      if (!hasFuel && !hasQty) {
        continue;
      }

      if (!hasFuel) {
        nextErrors[r.rowKey] = 'Selecciona el tipo de combustible para esta cantidad.';
        continue;
      }
      if (!hasQty || !r.validQty) {
        nextErrors[r.rowKey] = 'Ingresa una cantidad mayor que 0.';
        continue;
      }
      if (!r.fuel) {
        nextErrors[r.rowKey] = 'El combustible seleccionado no existe en Generales.';
        continue;
      }
      if (seenFuels.has(r.combustibleId)) {
        nextErrors[r.rowKey] = 'Este combustible ya está incluido en otra fila de la boleta.';
        continue;
      }
      seenFuels.add(r.combustibleId);

      const precioAplicado = round2(r.priceInfo.precio);
      const cantidadLitros = round2(r.qtyNum);
      validLineas.push({
        combustibleId: r.fuel.id,
        combustibleNombre: r.fuel.nombre,
        cantidadLitros,
        precioAplicado,
        importeCup: round2(cantidadLitros * precioAplicado),
      });
    }

    if (validLineas.length === 0 && !Object.keys(nextErrors).some((k) => k.startsWith('boleta-row-'))) {
      nextErrors.lineas = 'Agrega al menos un tipo de combustible con su cantidad asignada.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const nowIso = new Date().toISOString();
    const record: BoletaAsignacionRecord = {
      id:
        mode === 'edit' && initialRecord
          ? initialRecord.id
          : `bol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fecha,
      year: parsedDate.year,
      month: parsedDate.month,
      numeroBoleta: cleanBoleta,
      lineas: validLineas,
      totalLitros: round2(validLineas.reduce((acc, l) => acc + l.cantidadLitros, 0)),
      totalImporteCup: round2(validLineas.reduce((acc, l) => acc + l.importeCup, 0)),
      createdAt: mode === 'edit' && initialRecord ? initialRecord.createdAt : nowIso,
      createdBy:
        mode === 'edit' && initialRecord ? initialRecord.createdBy : currentUserLabel,
      updatedAt: nowIso,
      updatedBy: currentUserLabel,
    };

    try {
      submittingRef.current = true;
      setSubmitting(true);
      await onSave(record);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={mode === 'create' ? 'Nueva asignación por boleta' : 'Editar asignación por boleta'}
      subtitle="El mes se calcula desde la fecha y el importe en CUP se obtiene automáticamente con el precio de combustible vigente."
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="dist-boleta-assignment-form"
            disabled={submitting}
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:opacity-60"
          >
            {submitting
              ? 'Guardando...'
              : mode === 'create'
                ? 'Registrar asignación'
                : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form
        id="dist-boleta-assignment-form"
        onSubmit={handleSubmit}
        className="space-y-5"
        noValidate
      >
        {/* Cabecera: Fecha, Mes (auto) y No. Boleta */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div>
            <label
              htmlFor="bol-fecha"
              className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700"
            >
              <Calendar className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
              Fecha <span className="text-red-600">*</span>
            </label>
            <input
              id="bol-fecha"
              type="date"
              value={fecha}
              onChange={(e) => {
                setFecha(e.target.value);
                setErrors((prev) => {
                  if (!prev.fecha) return prev;
                  const copy = { ...prev };
                  delete copy.fecha;
                  return copy;
                });
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:outline-none focus:ring-2 focus:ring-[#EAF3FC]"
            />
            {errors.fecha && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.fecha}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="bol-mes"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Mes (automático)
            </label>
            <input
              id="bol-mes"
              type="text"
              readOnly
              tabIndex={-1}
              value={parsedDate.valid ? parsedDate.monthName : '—'}
              className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700"
            />
            {parsedDate.valid && (
              <p className="mt-1 font-mono text-[10px] text-slate-500">
                Año {parsedDate.year} · Mes {String(parsedDate.month).padStart(2, '0')}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="bol-numero"
              className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700"
            >
              <Receipt className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
              No. Boleta <span className="text-red-600">*</span>
            </label>
            <input
              id="bol-numero"
              type="text"
              maxLength={80}
              value={numeroBoleta}
              onChange={(e) => {
                setNumeroBoleta(e.target.value);
                setErrors((prev) => {
                  if (!prev.numeroBoleta) return prev;
                  const copy = { ...prev };
                  delete copy.numeroBoleta;
                  return copy;
                });
              }}
              placeholder="Ej: BOL-2026-001"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:outline-none focus:ring-2 focus:ring-[#EAF3FC]"
            />
            {errors.numeroBoleta && (
              <p className="mt-1 text-[11px] font-medium text-red-600">
                {errors.numeroBoleta}
              </p>
            )}
          </div>
        </div>

        {/* Líneas dinámicas de combustible */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B4F8A]">
              <Fuel className="h-4 w-4" aria-hidden="true" />
              Combustibles asignados
            </div>
            <span className="text-[11px] text-slate-500">
              Al completar la última fila aparece automáticamente otra para agregar otro combustible.
            </span>
          </div>

          {combustibles.length === 0 ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                No hay tipos de combustible registrados en <strong>Generales → Combustibles</strong>. Agrega al menos uno para poder crear asignaciones.
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Encabezados de columnas en escritorio */}
              <div className="hidden grid-cols-[1.5fr_1fr_1.1fr_auto] gap-2.5 px-1 text-[11px] font-semibold text-slate-600 sm:grid">
                <span>Tipo de combustible</span>
                <span>Cantidad asignada (L)</span>
                <span>Importe equivalente (CUP)</span>
                <span className="w-8" aria-hidden="true" />
              </div>

              {computedRows.map((row, idx) => {
                const rowError = errors[row.rowKey];
                const hasPrice = Boolean(row.fuel && row.priceInfo.precio > 0);
                const formattedImporte =
                  row.fuel && row.validQty
                    ? hasPrice
                      ? formatMoney(row.importe)
                      : 'Sin precio vigente'
                    : '$ 0.00';

                return (
                  <div
                    key={row.rowKey}
                    className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-2"
                  >
                    <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-[1.5fr_1fr_1.1fr_auto]">
                      {/* Tipo de combustible */}
                      <div>
                        <label
                          htmlFor={`bol-fuel-${idx}`}
                          className="mb-1 block text-[11px] font-medium text-slate-600 sm:sr-only"
                        >
                          Tipo de combustible #{idx + 1}
                        </label>
                        <select
                          id={`bol-fuel-${idx}`}
                          value={row.combustibleId}
                          onChange={(e) =>
                            handleRowChange(row.rowKey, 'combustibleId', e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:outline-none focus:ring-2 focus:ring-[#EAF3FC]"
                        >
                          <option value="">Selecciona combustible...</option>
                          {combustibles.map((c) => {
                            const takenElsewhere =
                              selectedFuelIds.has(c.id) && row.combustibleId !== c.id;
                            return (
                              <option
                                key={c.id}
                                value={c.id}
                                disabled={takenElsewhere}
                              >
                                {c.nombre}
                                {takenElsewhere ? ' (ya seleccionado)' : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      {/* Cantidad asignada (L) */}
                      <div>
                        <label
                          htmlFor={`bol-qty-${idx}`}
                          className="mb-1 block text-[11px] font-medium text-slate-600 sm:sr-only"
                        >
                          Cantidad asignada (L) #{idx + 1}
                        </label>
                        <input
                          id={`bol-qty-${idx}`}
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.cantidad}
                          onChange={(e) =>
                            handleRowChange(row.rowKey, 'cantidad', e.target.value)
                          }
                          placeholder="0.00"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-right font-mono text-xs tabular-nums text-slate-800 focus:border-[#0B5CAD] focus:outline-none focus:ring-2 focus:ring-[#EAF3FC]"
                        />
                      </div>

                      {/* Importe equivalente en CUP (no editable) */}
                      <div>
                        <label
                          htmlFor={`bol-imp-${idx}`}
                          className="mb-1 block text-[11px] font-medium text-slate-600 sm:sr-only"
                        >
                          Importe equivalente (CUP) #{idx + 1}
                        </label>
                        <input
                          id={`bol-imp-${idx}`}
                          type="text"
                          readOnly
                          tabIndex={-1}
                          value={formattedImporte}
                          aria-label={`Importe equivalente en dinero para fila ${idx + 1}`}
                          className={`w-full cursor-not-allowed rounded-lg border px-2.5 py-2 text-right font-mono text-xs font-semibold tabular-nums ${
                            row.fuel && row.validQty && !hasPrice
                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                              : 'border-slate-200 bg-slate-100 text-slate-800'
                          }`}
                        />
                        {row.fuel && (
                          <p
                            className={`mt-1 text-right font-mono text-[10px] ${
                              hasPrice ? 'text-slate-500' : 'text-amber-700'
                            }`}
                          >
                            {hasPrice
                              ? `Precio vigente: ${formatMoney(row.priceInfo.precio)}/L${
                                  row.priceInfo.isFallback ? ' (ref.)' : ''
                                }`
                              : 'Configura el precio en Generales → Combustibles'}
                          </p>
                        )}
                      </div>

                      {/* Quitar / limpiar fila */}
                      <div className="flex justify-end sm:pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.rowKey)}
                          disabled={
                            rows.length <= 2 &&
                            row.combustibleId === '' &&
                            row.cantidad === ''
                          }
                          title={rows.length <= 2 ? 'Limpiar fila' : 'Quitar fila'}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {rowError && (
                      <p className="mt-1.5 text-[11px] font-medium text-red-600">
                        {rowError}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {errors.lineas && (
            <p className="text-[11px] font-medium text-red-600">{errors.lineas}</p>
          )}

          {/* Totales de la boleta */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#CFE0F5] bg-[#EAF3FC]/70 px-3.5 py-2.5">
            <span className="text-xs font-medium text-[#0B4F8A]">
              Total boleta ({totals.filledCount}{' '}
              {totals.filledCount === 1 ? 'combustible' : 'combustibles'})
            </span>
            <div className="flex items-center gap-5 font-mono text-xs tabular-nums">
              <span className="text-slate-700">
                Volumen:{' '}
                <strong className="text-slate-900">
                  {formatNumber(totals.litros)} L
                </strong>
              </span>
              <span className="text-[#0B4F8A]">
                Importe:{' '}
                <strong className="text-[#0B5CAD]">
                  {formatMoney(totals.cup)}
                </strong>
              </span>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}
