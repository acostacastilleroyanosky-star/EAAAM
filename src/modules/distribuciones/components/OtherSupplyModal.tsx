import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { getApplicableFuelPrice, round2 } from '../../../services/combustibleEngine';
import type { OtherFuelSupplyRecord } from '../../../types/distribuciones';
import type { GeneralesCatalogState } from '../../../types/generales';
import { formatMoney } from '../../../utils/numberFormat';

interface OtherSupplyModalProps {
  open: boolean;
  catalogs: GeneralesCatalogState;
  procedimientos: string[];
  currentUserLabel: string;
  onClose: () => void;
  onSave: (record: OtherFuelSupplyRecord) => void;
}

export function OtherSupplyModal({
  open,
  catalogs,
  procedimientos,
  currentUserLabel,
  onClose,
  onSave,
}: OtherSupplyModalProps) {
  const [fecha, setFecha] = useState('');
  const [combustibleId, setCombustibleId] = useState('');
  const [procedimiento, setProcedimiento] = useState('');
  const [documento, setDocumento] = useState('');
  const [destino, setDestino] = useState('');
  const [litros, setLitros] = useState('');
  const [importeCup, setImporteCup] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFecha(new Date().toISOString().slice(0, 10));
    setCombustibleId(catalogs.combustible[0]?.id ?? '');
    setProcedimiento(procedimientos[0] ?? 'Entrega directa');
    setDocumento('');
    setDestino('');
    setLitros('');
    setImporteCup('');
    setObservaciones('');
  }, [open, catalogs.combustible, procedimientos]);

  const selectedFuel = useMemo(
    () => catalogs.combustible.find((c) => c.id === combustibleId),
    [catalogs.combustible, combustibleId]
  );

  const priceInfo = useMemo(
    () => getApplicableFuelPrice(selectedFuel, fecha || new Date().toISOString().slice(0, 10)),
    [selectedFuel, fecha]
  );

  const handleLitrosChange = (val: string) => {
    setLitros(val);
    const num = Number(val);
    if (val === '' || Number.isNaN(num) || num < 0) {
      setImporteCup('');
      return;
    }
    if (priceInfo.precio > 0) {
      setImporteCup(String(round2(num * priceInfo.precio)));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!fecha) nextErrors.fecha = 'La fecha es obligatoria.';
    if (!combustibleId) nextErrors.combustibleId = 'Selecciona un combustible.';
    if (!procedimiento.trim()) nextErrors.procedimiento = 'Indica el procedimiento.';
    const lNum = Number(litros);
    const cNum = Number(importeCup || 0);
    if (litros === '' || Number.isNaN(lNum) || lNum <= 0) {
      nextErrors.litros = 'Los litros deben ser mayores que 0.';
    }
    if (Number.isNaN(cNum) || cNum < 0) {
      nextErrors.importeCup = 'El importe no puede ser negativo.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const nowIso = new Date().toISOString();
    onSave({
      id: `oth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fecha,
      combustibleId,
      procedimiento: procedimiento.trim(),
      documento: documento.trim().toUpperCase(),
      destino: destino.trim(),
      litros: round2(lNum),
      precioAplicado: round2(priceInfo.precio),
      importeCup: round2(cNum),
      observaciones: observaciones.trim(),
      createdAt: nowIso,
      createdBy: currentUserLabel,
      updatedAt: nowIso,
      updatedBy: currentUserLabel,
    });
  };

  return (
    <Modal
      open={open}
      title="Registrar abastecimiento por otro procedimiento"
      subtitle="Para operaciones no realizadas mediante tarjetas magnéticas de flota"
      onClose={onClose}
      maxWidthClass="max-w-lg"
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
            form="dist-other-supply-form"
            className="rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            Registrar abastecimiento
          </button>
        </>
      }
    >
      <form id="dist-other-supply-form" onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="oth-fecha" className="mb-1 block text-xs font-medium text-slate-700">
              Fecha <span className="text-red-600">*</span>
            </label>
            <input
              id="oth-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800"
            />
            {errors.fecha && <p className="mt-1 text-[11px] text-red-600">{errors.fecha}</p>}
          </div>

          <div>
            <label htmlFor="oth-fuel" className="mb-1 block text-xs font-medium text-slate-700">
              Combustible <span className="text-red-600">*</span>
            </label>
            <select
              id="oth-fuel"
              value={combustibleId}
              onChange={(e) => setCombustibleId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">Selecciona...</option>
              {catalogs.combustible.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
            {errors.combustibleId && (
              <p className="mt-1 text-[11px] text-red-600">{errors.combustibleId}</p>
            )}
          </div>

          <div>
            <label htmlFor="oth-proc" className="mb-1 block text-xs font-medium text-slate-700">
              Procedimiento <span className="text-red-600">*</span>
            </label>
            <select
              id="oth-proc"
              value={procedimiento}
              onChange={(e) => setProcedimiento(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              {procedimientos.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="oth-doc" className="mb-1 block text-xs font-medium text-slate-700">
              Documento / Vale
            </label>
            <input
              id="oth-doc"
              type="text"
              value={documento}
              onChange={(e) => setDocumento(e.target.value)}
              placeholder="Ej. VALE-045"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-800"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="oth-destino" className="mb-1 block text-xs font-medium text-slate-700">
              Destino / Equipo / Área
            </label>
            <input
              id="oth-destino"
              type="text"
              value={destino}
              onChange={(e) => setDestino(e.target.value)}
              placeholder="Ej. Motobomba, Área técnica..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            />
          </div>

          <div>
            <label htmlFor="oth-litros" className="mb-1 block text-xs font-medium text-slate-700">
              Litros (L) <span className="text-red-600">*</span>
            </label>
            <input
              id="oth-litros"
              type="number"
              step="0.01"
              min="0.01"
              value={litros}
              onChange={(e) => handleLitrosChange(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800"
            />
            {errors.litros && <p className="mt-1 text-[11px] text-red-600">{errors.litros}</p>}
          </div>

          <div>
            <label htmlFor="oth-importe" className="mb-1 block text-xs font-medium text-slate-700">
              Importe (CUP)
            </label>
            <input
              id="oth-importe"
              type="number"
              step="0.01"
              min="0"
              value={importeCup}
              onChange={(e) => setImporteCup(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800"
            />
            {selectedFuel && (
              <p className="mt-1 font-mono text-[10px] text-slate-500">
                Precio: {formatMoney(priceInfo.precio)}/L
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="oth-obs" className="mb-1 block text-xs font-medium text-slate-700">
            Observaciones
          </label>
          <textarea
            id="oth-obs"
            rows={2}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
          />
        </div>
      </form>
    </Modal>
  );
}
