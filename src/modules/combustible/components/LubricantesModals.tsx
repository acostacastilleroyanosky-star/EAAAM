import { useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  LUBRICANTE_CATEGORIAS,
  LUBRICANTE_UM_OPTIONS,
  type LubricanteCategoria,
  type LubricanteMovimientoRecord,
  type LubricanteMovimientoTipo,
  type LubricanteSaldoFinalRow,
  type LubricanteSaldoInicialRecord,
} from '../../../types/lubricantes';
import { buildLubricanteLineKey } from '../../../services/lubricantesRepository';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';
import { round2Lub } from './lubricantesCalculations';

interface SaldoInicialModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  year: number;
  month: number;
  currentUserLabel: string;
  initialRecord: LubricanteSaldoInicialRecord | null;
  onClose: () => void;
  onSave: (record: LubricanteSaldoInicialRecord) => Promise<void>;
}

export function SaldoInicialModal({
  open,
  mode,
  year,
  month,
  currentUserLabel,
  initialRecord,
  onClose,
  onSave,
}: SaldoInicialModalProps) {
  const [codigo, setCodigo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoria, setCategoria] = useState<LubricanteCategoria>('ACEITE MOTOR');
  const [um, setUm] = useState('L');
  const [ubicacion, setUbicacion] = useState('');
  const [cantidad, setCantidad] = useState('');
  const [precio, setPrecio] = useState('');
  const [cuentaContable, setCuentaContable] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    if (mode === 'edit' && initialRecord) {
      setCodigo(initialRecord.codigo);
      setDescripcion(initialRecord.descripcion);
      setCategoria(initialRecord.categoria);
      setUm(initialRecord.um);
      setUbicacion(initialRecord.ubicacion);
      setCantidad(String(initialRecord.cantidad));
      setPrecio(String(initialRecord.precio));
      setCuentaContable(initialRecord.cuentaContable);
      setObservaciones(initialRecord.observaciones);
    } else {
      setCodigo('');
      setDescripcion('');
      setCategoria('ACEITE MOTOR');
      setUm('L');
      setUbicacion('Almacén Principal');
      setCantidad('');
      setPrecio('');
      setCuentaContable('');
      setObservaciones('');
    }
  }, [open, mode, initialRecord]);

  const parsedCantidad = Number(cantidad);
  const parsedPrecio = Number(precio);
  const computedImporte =
    Number.isFinite(parsedCantidad) && Number.isFinite(parsedPrecio)
      ? round2Lub(Math.max(0, parsedCantidad) * Math.max(0, parsedPrecio))
      : 0;

  const handleSubmit = async () => {
    if (!codigo.trim()) {
      setError('El código del producto es obligatorio.');
      return;
    }
    if (!descripcion.trim()) {
      setError('La descripción del producto es obligatoria.');
      return;
    }
    if (!um.trim()) {
      setError('La unidad de medida (UM) es obligatoria.');
      return;
    }
    if (!Number.isFinite(parsedCantidad) || parsedCantidad < 0) {
      setError('La cantidad debe ser un número válido mayor o igual a 0.');
      return;
    }
    if (!Number.isFinite(parsedPrecio) || parsedPrecio < 0) {
      setError('El precio debe ser un número válido mayor o igual a 0.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const id =
        mode === 'edit' && initialRecord
          ? initialRecord.id
          : `lub_si_${year}_${String(month).padStart(2, '0')}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await onSave({
        id,
        year,
        month,
        codigo: codigo.trim().toUpperCase(),
        descripcion: descripcion.trim(),
        categoria,
        um: um.trim(),
        ubicacion: ubicacion.trim(),
        cantidad: round2Lub(parsedCantidad),
        precio: Math.round(parsedPrecio * 10000) / 10000,
        importe: computedImporte,
        cuentaContable: cuentaContable.trim(),
        observaciones: observaciones.trim(),
        updatedAt: new Date().toISOString(),
        updatedBy: currentUserLabel,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={mode === 'edit' ? 'Editar renglón de saldo inicial' : 'Nuevo renglón de saldo inicial'}
      subtitle={`Período ${String(month).padStart(2, '0')}/${year} · Inventario de lubricantes`}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B4F8A] disabled:opacity-50"
          >
            {saving ? 'Guardando...' : mode === 'edit' ? 'Guardar cambios' : 'Agregar al saldo inicial'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="lub-si-codigo" className="mb-1 block text-xs font-medium text-slate-700">
              Código *
            </label>
            <input
              id="lub-si-codigo"
              type="text"
              maxLength={40}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Ej. LUB-001"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="lub-si-desc" className="mb-1 block text-xs font-medium text-slate-700">
              Descripción *
            </label>
            <input
              id="lub-si-desc"
              type="text"
              maxLength={180}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Ej. Aceite de motor SAE 15W-40"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="lub-si-cat" className="mb-1 block text-xs font-medium text-slate-700">
              Categoría *
            </label>
            <select
              id="lub-si-cat"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as LubricanteCategoria)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {LUBRICANTE_CATEGORIAS.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lub-si-um" className="mb-1 block text-xs font-medium text-slate-700">
              UM *
            </label>
            <select
              id="lub-si-um"
              value={um}
              onChange={(e) => setUm(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {LUBRICANTE_UM_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lub-si-ubi" className="mb-1 block text-xs font-medium text-slate-700">
              Ubicación
            </label>
            <input
              id="lub-si-ubi"
              type="text"
              maxLength={120}
              value={ubicacion}
              onChange={(e) => setUbicacion(e.target.value)}
              placeholder="Almacén / Taller"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <label htmlFor="lub-si-cant" className="mb-1 block text-xs font-medium text-slate-700">
              Cantidad *
            </label>
            <input
              id="lub-si-cant"
              type="number"
              min="0"
              step="0.01"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lub-si-precio" className="mb-1 block text-xs font-medium text-slate-700">
              Precio unit. ($) *
            </label>
            <input
              id="lub-si-precio"
              type="number"
              min="0"
              step="0.0001"
              value={precio}
              onChange={(e) => setPrecio(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-slate-700">Importe ($)</span>
            <div className="flex h-[34px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs font-semibold text-slate-900 tabular-nums">
              {formatMoney(computedImporte)}
            </div>
          </div>

          <div>
            <label htmlFor="lub-si-cuenta" className="mb-1 block text-xs font-medium text-slate-700">
              Cuenta Contable
            </label>
            <input
              id="lub-si-cuenta"
              type="text"
              maxLength={60}
              value={cuentaContable}
              onChange={(e) => setCuentaContable(e.target.value)}
              placeholder="Ej. 183-10"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="lub-si-obs" className="mb-1 block text-xs font-medium text-slate-700">
            Observaciones
          </label>
          <textarea
            id="lub-si-obs"
            rows={2}
            maxLength={300}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Notas opcionales del saldo inicial..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
          />
        </div>
      </div>
    </Modal>
  );
}

interface MovimientoLubricanteModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  tipo: LubricanteMovimientoTipo;
  defaultCategoria?: LubricanteCategoria;
  year: number;
  month: number;
  currentUserLabel: string;
  initialRecord: LubricanteMovimientoRecord | null;
  productosDisponibles: readonly LubricanteSaldoFinalRow[];
  onClose: () => void;
  onSave: (record: LubricanteMovimientoRecord) => Promise<void>;
}

export function MovimientoLubricanteModal({
  open,
  mode,
  tipo,
  defaultCategoria = 'ACEITE MOTOR',
  year,
  month,
  currentUserLabel,
  initialRecord,
  productosDisponibles,
  onClose,
  onSave,
}: MovimientoLubricanteModalProps) {
  const [currentTipo, setCurrentTipo] = useState<LubricanteMovimientoTipo>(tipo);
  const [selectedProdKey, setSelectedProdKey] = useState('__manual__');
  const [fecha, setFecha] = useState('');
  const [documento, setDocumento] = useState('');
  const [codigo, setCodigo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoria, setCategoria] = useState<LubricanteCategoria>(defaultCategoria);
  const [um, setUm] = useState('L');
  const [ubicacion, setUbicacion] = useState('Almacén Principal');
  const [cantidad, setCantidad] = useState('');
  const [precio, setPrecio] = useState('');
  const [cuentaContable, setCuentaContable] = useState('');
  const [contraparte, setContraparte] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const monthStr = String(month).padStart(2, '0');
  const minDate = `${year}-${monthStr}-01`;
  const maxDate = `${year}-${monthStr}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    const today = new Date().toISOString().slice(0, 10);
    const defaultFecha = today >= minDate && today <= maxDate ? today : minDate;

    if (mode === 'edit' && initialRecord) {
      const k = buildLubricanteLineKey(initialRecord.codigo, initialRecord.ubicacion);
      const exists = productosDisponibles.some((p) => p.key === k);
      setCurrentTipo(initialRecord.tipo);
      setSelectedProdKey(exists ? k : '__manual__');
      setFecha(initialRecord.fecha);
      setDocumento(initialRecord.documento);
      setCodigo(initialRecord.codigo);
      setDescripcion(initialRecord.descripcion);
      setCategoria(initialRecord.categoria);
      setUm(initialRecord.um);
      setUbicacion(initialRecord.ubicacion);
      setCantidad(String(initialRecord.cantidad));
      setPrecio(String(initialRecord.precio));
      setCuentaContable(initialRecord.cuentaContable);
      setContraparte(initialRecord.contraparte);
      setObservaciones(initialRecord.observaciones);
    } else {
      setCurrentTipo(tipo);
      setSelectedProdKey('__manual__');
      setFecha(defaultFecha);
      setDocumento('');
      setCodigo('');
      setDescripcion('');
      setCategoria(defaultCategoria);
      setUm('L');
      setUbicacion('Almacén Principal');
      setCantidad('');
      setPrecio('');
      setCuentaContable('');
      setContraparte('');
      setObservaciones('');
    }
  }, [open, mode, tipo, initialRecord, defaultCategoria, minDate, maxDate, productosDisponibles]);

  const handleSelectProducto = (key: string) => {
    setSelectedProdKey(key);
    if (key === '__manual__') return;
    const found = productosDisponibles.find((p) => p.key === key);
    if (!found) return;
    setCodigo(found.codigo);
    setDescripcion(found.descripcion);
    setCategoria(found.categoria);
    setUm(found.um);
    setUbicacion(found.ubicacion);
    setPrecio(String(found.finalPrecio || ''));
    setCuentaContable(found.cuentaContable);
  };

  const parsedCantidad = Number(cantidad);
  const parsedPrecio = Number(precio);
  const computedImporte =
    Number.isFinite(parsedCantidad) && Number.isFinite(parsedPrecio)
      ? round2Lub(Math.max(0, parsedCantidad) * Math.max(0, parsedPrecio))
      : 0;

  const stockInfo = useMemo(() => {
    if (currentTipo !== 'Salida' || !codigo.trim()) return null;
    const key = buildLubricanteLineKey(codigo, ubicacion);
    const prod = productosDisponibles.find((p) => p.key === key);
    if (!prod) return { disponible: 0, found: false };
    const ownPrevQty =
      mode === 'edit' &&
      initialRecord &&
      initialRecord.tipo === 'Salida' &&
      buildLubricanteLineKey(initialRecord.codigo, initialRecord.ubicacion) === key
        ? initialRecord.cantidad
        : 0;
    const disponible = round2Lub(prod.finalCantidad + ownPrevQty);
    return { disponible, found: true, um: prod.um };
  }, [currentTipo, codigo, ubicacion, productosDisponibles, mode, initialRecord]);

  const exceedsStock =
    currentTipo === 'Salida' &&
    stockInfo !== null &&
    Number.isFinite(parsedCantidad) &&
    parsedCantidad > stockInfo.disponible + 0.0001;

  const handleSubmit = async () => {
    if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      setError('Selecciona una fecha válida.');
      return;
    }
    if (!codigo.trim()) {
      setError('El código del producto es obligatorio.');
      return;
    }
    if (!descripcion.trim()) {
      setError('La descripción del producto es obligatoria.');
      return;
    }
    if (!Number.isFinite(parsedCantidad) || parsedCantidad <= 0) {
      setError('La cantidad debe ser mayor que 0.');
      return;
    }
    if (!Number.isFinite(parsedPrecio) || parsedPrecio < 0) {
      setError('El precio debe ser un número válido mayor o igual a 0.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const id =
        mode === 'edit' && initialRecord
          ? initialRecord.id
          : `lub_${currentTipo === 'Entrada' ? 'in' : 'out'}_${year}_${monthStr}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await onSave({
        id,
        year,
        month,
        tipo: currentTipo,
        fecha,
        documento: documento.trim(),
        codigo: codigo.trim().toUpperCase(),
        descripcion: descripcion.trim(),
        categoria,
        um: um.trim() || 'L',
        ubicacion: ubicacion.trim(),
        cantidad: round2Lub(parsedCantidad),
        precio: Math.round(parsedPrecio * 10000) / 10000,
        importe: computedImporte,
        cuentaContable: cuentaContable.trim(),
        contraparte: contraparte.trim(),
        observaciones: observaciones.trim(),
        createdAt: mode === 'edit' && initialRecord ? initialRecord.createdAt : now,
        updatedAt: now,
        updatedBy: currentUserLabel,
      });
    } finally {
      setSaving(false);
    }
  };

  const isEntrada = currentTipo === 'Entrada';

  return (
    <Modal
      open={open}
      title={
        mode === 'edit'
          ? isEntrada
            ? 'Editar entrada (compra)'
            : 'Editar salida (consumo)'
          : 'Nuevo movimiento'
      }
      subtitle={`Período ${monthStr}/${year} · ${isEntrada ? 'Ingreso de stock al inventario' : 'Consumo agrupado por categoría'}`}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className={`rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
              isEntrada
                ? 'bg-emerald-700 hover:bg-emerald-800'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {saving
              ? 'Guardando...'
              : mode === 'edit'
                ? 'Guardar cambios'
                : isEntrada
                  ? 'Registrar entrada'
                  : 'Registrar salida'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {mode === 'create' && (
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700">
              Tipo de movimiento *
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCurrentTipo('Entrada')}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  currentTipo === 'Entrada'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-500/30'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Entrada (Compra)
              </button>
              <button
                type="button"
                onClick={() => setCurrentTipo('Salida')}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  currentTipo === 'Salida'
                    ? 'border-amber-600 bg-amber-50 text-amber-800 ring-1 ring-amber-500/30'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Salida (Consumo)
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {productosDisponibles.length > 0 && (
          <div>
            <label htmlFor="lub-mov-prod" className="mb-1 block text-xs font-medium text-slate-700">
              Seleccionar producto existente (autocompleta datos)
            </label>
            <select
              id="lub-mov-prod"
              value={selectedProdKey}
              onChange={(e) => handleSelectProducto(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              <option value="__manual__">— Ingresar manualmente / nuevo producto —</option>
              {productosDisponibles.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.codigo} · {p.descripcion} ({p.ubicacion || 'Sin ubic.'}) — Disp.:{' '}
                  {formatNumber(p.finalCantidad)} {p.um}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="lub-mov-fecha" className="mb-1 block text-xs font-medium text-slate-700">
              Fecha *
            </label>
            <input
              id="lub-mov-fecha"
              type="date"
              min={minDate}
              max={maxDate}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lub-mov-doc" className="mb-1 block text-xs font-medium text-slate-700">
              {isEntrada ? 'No. Factura / Recepción' : 'No. Vale / Solicitud'}
            </label>
            <input
              id="lub-mov-doc"
              type="text"
              maxLength={80}
              value={documento}
              onChange={(e) => setDocumento(e.target.value)}
              placeholder={isEntrada ? 'Ej. FAC-042' : 'Ej. VAL-108'}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lub-mov-cat" className="mb-1 block text-xs font-medium text-slate-700">
              Categoría *
            </label>
            <select
              id="lub-mov-cat"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as LubricanteCategoria)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {LUBRICANTE_CATEGORIAS.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="lub-mov-codigo" className="mb-1 block text-xs font-medium text-slate-700">
              Código *
            </label>
            <input
              id="lub-mov-codigo"
              type="text"
              maxLength={40}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Ej. LUB-001"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="lub-mov-desc" className="mb-1 block text-xs font-medium text-slate-700">
              Descripción *
            </label>
            <input
              id="lub-mov-desc"
              type="text"
              maxLength={180}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Nombre o especificación del lubricante"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="lub-mov-um" className="mb-1 block text-xs font-medium text-slate-700">
              UM *
            </label>
            <select
              id="lub-mov-um"
              value={um}
              onChange={(e) => setUm(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {LUBRICANTE_UM_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lub-mov-ubi" className="mb-1 block text-xs font-medium text-slate-700">
              Ubicación
            </label>
            <input
              id="lub-mov-ubi"
              type="text"
              maxLength={120}
              value={ubicacion}
              onChange={(e) => setUbicacion(e.target.value)}
              placeholder="Almacén / Taller"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lub-mov-cuenta" className="mb-1 block text-xs font-medium text-slate-700">
              Cuenta Contable
            </label>
            <input
              id="lub-mov-cuenta"
              type="text"
              maxLength={60}
              value={cuentaContable}
              onChange={(e) => setCuentaContable(e.target.value)}
              placeholder="Ej. 183-10"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="lub-mov-cant" className="mb-1 block text-xs font-medium text-slate-700">
              Cantidad *
            </label>
            <input
              id="lub-mov-cant"
              type="number"
              min="0"
              step="0.01"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              placeholder="0.00"
              className={`w-full rounded-lg border px-3 py-2 font-mono text-xs text-slate-800 focus:ring-2 focus:outline-none ${
                exceedsStock
                  ? 'border-amber-400 focus:border-amber-600 focus:ring-amber-200'
                  : 'border-slate-300 focus:border-[#0B5CAD] focus:ring-[#0B5CAD]/15'
              }`}
            />
            {stockInfo && (
              <p
                className={`mt-1 text-[10.5px] font-medium ${
                  exceedsStock ? 'text-amber-700' : 'text-slate-500'
                }`}
              >
                {stockInfo.found
                  ? `Disponible: ${formatNumber(stockInfo.disponible)} ${stockInfo.um}`
                  : 'Sin existencia previa registrada para este código/ubicación'}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="lub-mov-precio" className="mb-1 block text-xs font-medium text-slate-700">
              Precio unit. ($) *
            </label>
            <input
              id="lub-mov-precio"
              type="number"
              min="0"
              step="0.0001"
              value={precio}
              onChange={(e) => setPrecio(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-slate-700">Importe ($)</span>
            <div className="flex h-[34px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs font-semibold text-slate-900 tabular-nums">
              {formatMoney(computedImporte)}
            </div>
          </div>
        </div>

        {exceedsStock && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              La cantidad de salida supera el disponible actual ({formatNumber(stockInfo!.disponible)}). El saldo final quedará negativo hasta conciliar o registrar la entrada correspondiente.
            </span>
          </div>
        )}

        <div>
          <label htmlFor="lub-mov-cp" className="mb-1 block text-xs font-medium text-slate-700">
            {isEntrada ? 'Proveedor / Origen' : 'Destino / Vehículo / Equipo'}
          </label>
          <input
            id="lub-mov-cp"
            type="text"
            maxLength={160}
            value={contraparte}
            onChange={(e) => setContraparte(e.target.value)}
            placeholder={
              isEntrada
                ? 'Ej. CUPET / Comercializadora / Proveedor'
                : 'Ej. Matrícula, Grupo Electrógeno, Taller'
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="lub-mov-obs" className="mb-1 block text-xs font-medium text-slate-700">
            Observaciones
          </label>
          <textarea
            id="lub-mov-obs"
            rows={2}
            maxLength={300}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Notas adicionales opcionales..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
          />
        </div>
      </div>
    </Modal>
  );
}
