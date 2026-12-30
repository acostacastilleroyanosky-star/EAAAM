import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { round2, validateFincimexChange } from '../../../services/combustibleEngine';
import type { FincimexMovementRecord } from '../../../types/combustible';
import type { GeneralesCatalogState } from '../../../types/generales';
import { formatMoney } from '../../../utils/numberFormat';

interface FincimexFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  defaultAccountId: string;
  initialRecord: FincimexMovementRecord | null;
  catalogs: GeneralesCatalogState;
  allEntries: FincimexMovementRecord[];
  currentUserLabel?: string;
  onClose: () => void;
  onSave: (entry: FincimexMovementRecord) => void;
}

export function FincimexFormModal({
  open,
  mode,
  defaultAccountId,
  initialRecord,
  catalogs,
  allEntries,
  currentUserLabel,
  onClose,
  onSave,
}: FincimexFormModalProps) {
  const [cuentaId, setCuentaId] = useState('');
  const [fecha, setFecha] = useState('');
  const [documento, setDocumento] = useState('');
  const [credito, setCredito] = useState('0');
  const [debito, setDebito] = useState('0');
  const [enganchePos, setEnganchePos] = useState('0');
  const [devoluciones, setDevoluciones] = useState('0');
  const [otrasEntradas, setOtrasEntradas] = useState('0');
  const [otrasSalidas, setOtrasSalidas] = useState('0');
  const [observaciones, setObservaciones] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (mode === 'edit' && initialRecord) {
      setCuentaId(initialRecord.cuentaId);
      setFecha(initialRecord.fecha);
      setDocumento(initialRecord.documento);
      setCredito(String(initialRecord.credito));
      setDebito(String(initialRecord.debito));
      setEnganchePos(String(initialRecord.enganchePos));
      setDevoluciones(String(initialRecord.devoluciones));
      setOtrasEntradas(String(initialRecord.otrasEntradas));
      setOtrasSalidas(String(initialRecord.otrasSalidas));
      setObservaciones(initialRecord.observaciones);
      return;
    }

    setCuentaId(defaultAccountId || catalogs.fincimex[0]?.id || '');
    setFecha(new Date().toISOString().slice(0, 10));
    setDocumento('');
    setCredito('0');
    setDebito('0');
    setEnganchePos('0');
    setDevoluciones('0');
    setOtrasEntradas('0');
    setOtrasSalidas('0');
    setObservaciones('');
  }, [open, mode, defaultAccountId, initialRecord, catalogs.fincimex]);

  const totalEntradas = useMemo(
    () =>
      round2(
        Math.max(0, Number(credito || 0)) +
          Math.max(0, Number(devoluciones || 0)) +
          Math.max(0, Number(otrasEntradas || 0))
      ),
    [credito, devoluciones, otrasEntradas]
  );

  const totalSalidas = useMemo(
    () =>
      round2(
        Math.max(0, Number(debito || 0)) +
          Math.max(0, Number(enganchePos || 0)) +
          Math.max(0, Number(otrasSalidas || 0))
      ),
    [debito, enganchePos, otrasSalidas]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cuenta = catalogs.fincimex.find((c) => c.id === cuentaId);
    if (!cuenta) {
      setError('Selecciona una cuenta FINCIMEX válida.');
      return;
    }
    if (!fecha) {
      setError('La fecha es obligatoria.');
      return;
    }
    if (!documento.trim()) {
      setError('El número de boleta o documento es obligatorio.');
      return;
    }

    const nums = [credito, debito, enganchePos, devoluciones, otrasEntradas, otrasSalidas].map(
      (v) => Number(v || 0)
    );
    if (nums.some((n) => Number.isNaN(n) || n < 0)) {
      setError('Todos los importes financieros deben ser mayores o iguales a 0.');
      return;
    }
    if (totalEntradas === 0 && totalSalidas === 0) {
      setError('Registra al menos un importe mayor a 0 en entradas o salidas.');
      return;
    }

    const nowIso = new Date().toISOString();
    const actorName = (currentUserLabel ?? '').trim() || 'Usuario EAAAM';
    const preservedCreatedBy =
      mode === 'edit' && initialRecord?.createdBy
        ? initialRecord.createdBy
        : mode === 'create'
          ? actorName
          : undefined;

    const candidate: FincimexMovementRecord = {
      id: mode === 'edit' && initialRecord ? initialRecord.id : `fmov-${Date.now()}`,
      cuentaId,
      fecha,
      createdAt:
        mode === 'edit' && initialRecord
          ? initialRecord.createdAt
          : nowIso,
      documento: documento.trim().toUpperCase(),
      credito: round2(Number(credito || 0)),
      debito: round2(Number(debito || 0)),
      enganchePos: round2(Number(enganchePos || 0)),
      devoluciones: round2(Number(devoluciones || 0)),
      otrasEntradas: round2(Number(otrasEntradas || 0)),
      otrasSalidas: round2(Number(otrasSalidas || 0)),
      observaciones: observaciones.trim(),
      ...(preservedCreatedBy ? { createdBy: preservedCreatedBy } : {}),
      updatedAt: nowIso,
      updatedBy: actorName,
    };

    const nextEntries =
      mode === 'edit'
        ? allEntries.map((item) => (item.id === candidate.id ? candidate : item))
        : [...allEntries, candidate];

    const validation = validateFincimexChange(cuenta, nextEntries, candidate);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    onSave(candidate);
  };

  return (
    <Modal
      open={open}
      title={
        mode === 'create'
          ? 'Registrar movimiento en cuenta FINCIMEX'
          : 'Editar movimiento de cuenta FINCIMEX'
      }
      subtitle="Control financiero de débitos, créditos, enganches POS, devoluciones y ajustes"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="fincimex-movement-form"
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
          >
            {mode === 'create' ? 'Guardar movimiento' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="fincimex-movement-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="finm-cuenta" className="mb-1 block text-xs font-medium text-slate-700">
              Cuenta FINCIMEX <span className="text-red-600">*</span>
            </label>
            <select
              id="finm-cuenta"
              value={cuentaId}
              onChange={(e) => setCuentaId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            >
              <option value="">Selecciona una cuenta FINCIMEX...</option>
              {catalogs.fincimex.map((c) => {
                const fuel = catalogs.combustible.find((f) => f.id === c.combustibleId);
                return (
                  <option key={c.id} value={c.id}>
                    {c.identificacionCuenta} · {fuel?.nombre ?? 'Combustible'}
                  </option>
                );
              })}
            </select>
            {catalogs.fincimex.length === 0 && (
              <p className="mt-1 text-[11px] text-amber-700">
                No hay cuentas FINCIMEX registradas en Generales todavía.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="finm-fecha" className="mb-1 block text-xs font-medium text-slate-700">
              Fecha <span className="text-red-600">*</span>
            </label>
            <input
              id="finm-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="finm-doc" className="mb-1 block text-xs font-medium text-slate-700">
              Boleta / Documento de referencia <span className="text-red-600">*</span>
            </label>
            <input
              id="finm-doc"
              type="text"
              value={documento}
              onChange={(e) => setDocumento(e.target.value)}
              placeholder="Ej. BOL-2603-310"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
          {/* Entradas */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-emerald-800">Conceptos de entrada (+)</h3>
              <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700">
                {formatMoney(totalEntradas)}
              </span>
            </div>
            <div>
              <label htmlFor="finm-cred" className="mb-1 block text-xs text-slate-700">
                Créditos ($)
              </label>
              <input
                id="finm-cred"
                type="number"
                step="0.01"
                min="0"
                value={credito}
                onChange={(e) => setCredito(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
              />
            </div>
            <div>
              <label htmlFor="finm-dev" className="mb-1 block text-xs text-slate-700">
                Devoluciones ($)
              </label>
              <input
                id="finm-dev"
                type="number"
                step="0.01"
                min="0"
                value={devoluciones}
                onChange={(e) => setDevoluciones(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
              />
            </div>
            <div>
              <label htmlFor="finm-oent" className="mb-1 block text-xs text-slate-700">
                Otras entradas ($)
              </label>
              <input
                id="finm-oent"
                type="number"
                step="0.01"
                min="0"
                value={otrasEntradas}
                onChange={(e) => setOtrasEntradas(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
              />
            </div>
          </div>

          {/* Salidas */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-amber-800">Conceptos de salida (−)</h3>
              <span className="font-mono text-xs font-semibold tabular-nums text-amber-700">
                {formatMoney(totalSalidas)}
              </span>
            </div>
            <div>
              <label htmlFor="finm-deb" className="mb-1 block text-xs text-slate-700">
                Débitos ($)
              </label>
              <input
                id="finm-deb"
                type="number"
                step="0.01"
                min="0"
                value={debito}
                onChange={(e) => setDebito(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
              />
            </div>
            <div>
              <label htmlFor="finm-pos" className="mb-1 block text-xs text-slate-700">
                Enganches POS ($)
              </label>
              <input
                id="finm-pos"
                type="number"
                step="0.01"
                min="0"
                value={enganchePos}
                onChange={(e) => setEnganchePos(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
              />
            </div>
            <div>
              <label htmlFor="finm-osal" className="mb-1 block text-xs text-slate-700">
                Otras salidas ($)
              </label>
              <input
                id="finm-osal"
                type="number"
                step="0.01"
                min="0"
                value={otrasSalidas}
                onChange={(e) => setOtrasSalidas(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
              />
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="finm-obs" className="mb-1 block text-xs font-medium text-slate-700">
            Observaciones
          </label>
          <textarea
            id="finm-obs"
            rows={2}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Detalle contable del movimiento en cuenta..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}
      </form>
    </Modal>
  );
}
