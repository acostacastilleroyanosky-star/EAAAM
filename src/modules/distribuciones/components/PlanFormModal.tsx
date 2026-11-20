import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Info } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { getApplicableFuelPrice, round2 } from '../../../services/combustibleEngine';
import { SPANISH_MONTHS } from '../../../services/distribucionesEngine';
import type { FuelPlanRecord, PlanStatus } from '../../../types/distribuciones';
import type { GeneralesCatalogState } from '../../../types/generales';
import { formatMoney } from '../../../utils/numberFormat';

interface PlanFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialRecord: FuelPlanRecord | null;
  defaultYear: number;
  defaultMonth: number;
  catalogs: GeneralesCatalogState;
  existingPlans: FuelPlanRecord[];
  hasDependentRecords: boolean;
  currentUserLabel: string;
  onClose: () => void;
  onSave: (record: FuelPlanRecord, modificationReason?: string) => void;
}

const PLAN_STATUS_OPTIONS: PlanStatus[] = [
  'Borrador',
  'Aprobado',
  'En ejecución',
  'Cerrado',
  'Anulado',
];

export function PlanFormModal({
  open,
  mode,
  initialRecord,
  defaultYear,
  defaultMonth,
  catalogs,
  existingPlans,
  hasDependentRecords,
  currentUserLabel,
  onClose,
  onSave,
}: PlanFormModalProps) {
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);
  const [combustibleId, setCombustibleId] = useState('');
  const [cantidadPlanificadaLitros, setCantidadPlanificadaLitros] = useState('');
  const [importePlanificadoCup, setImportePlanificadoCup] = useState('');
  const [estado, setEstado] = useState<PlanStatus>('Aprobado');
  const [observaciones, setObservaciones] = useState('');
  const [modificationReason, setModificationReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setModificationReason('');

    if (mode === 'edit' && initialRecord) {
      setCodigo(initialRecord.codigo);
      setNombre(initialRecord.nombre);
      setYear(initialRecord.year);
      setMonth(initialRecord.month);
      setCombustibleId(initialRecord.combustibleId);
      setCantidadPlanificadaLitros(String(initialRecord.cantidadPlanificadaLitros));
      setImportePlanificadoCup(String(initialRecord.importePlanificadoCup));
      setEstado(initialRecord.estado);
      setObservaciones(initialRecord.observaciones);
      return;
    }

    const firstFuel = catalogs.combustible[0];
    const mStr = String(defaultMonth).padStart(2, '0');
    setCodigo(`PLAN-${defaultYear}-${mStr}`);
    setNombre(
      `Plan ${SPANISH_MONTHS[defaultMonth - 1] ?? mStr} ${defaultYear}${
        firstFuel ? ` · ${firstFuel.nombre}` : ''
      }`
    );
    setYear(defaultYear);
    setMonth(defaultMonth);
    setCombustibleId(firstFuel?.id ?? '');
    setCantidadPlanificadaLitros('');
    setImportePlanificadoCup('');
    setEstado('Aprobado');
    setObservaciones('');
  }, [open, mode, initialRecord, defaultYear, defaultMonth, catalogs.combustible]);

  const selectedFuel = useMemo(
    () => catalogs.combustible.find((c) => c.id === combustibleId),
    [catalogs.combustible, combustibleId]
  );

  const periodReferenceDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const priceInfo = useMemo(
    () => getApplicableFuelPrice(selectedFuel, periodReferenceDate),
    [selectedFuel, periodReferenceDate]
  );

  const handleLitrosChange = (raw: string) => {
    setCantidadPlanificadaLitros(raw);
    const num = Number(raw);
    if (raw === '' || Number.isNaN(num) || num < 0) {
      setImportePlanificadoCup('');
      return;
    }
    if (priceInfo.precio > 0) {
      setImportePlanificadoCup(String(round2(num * priceInfo.precio)));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!codigo.trim()) nextErrors.codigo = 'El código del plan es obligatorio.';
    if (!nombre.trim()) nextErrors.nombre = 'El nombre descriptivo del plan es obligatorio.';
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      nextErrors.year = 'Ingresa un año válido.';
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      nextErrors.month = 'Selecciona un mes válido.';
    }
    if (!combustibleId || !selectedFuel) {
      nextErrors.combustibleId = 'Selecciona un tipo de combustible registrado en Generales.';
    }

    const litersNum = Number(cantidadPlanificadaLitros);
    const cupNum = Number(importePlanificadoCup || 0);
    if (cantidadPlanificadaLitros === '' || Number.isNaN(litersNum) || litersNum <= 0) {
      nextErrors.cantidadPlanificadaLitros = 'La cantidad planificada en litros debe ser mayor que 0.';
    }
    if (Number.isNaN(cupNum) || cupNum < 0) {
      nextErrors.importePlanificadoCup = 'El importe planificado en CUP no puede ser negativo.';
    }

    const duplicatedCode = existingPlans.some(
      (p) =>
        p.id !== initialRecord?.id &&
        p.codigo.trim().toLowerCase() === codigo.trim().toLowerCase()
    );
    if (duplicatedCode) {
      nextErrors.codigo = `Ya existe un plan con el código "${codigo.trim()}".`;
    }

    if (mode === 'edit' && !modificationReason.trim()) {
      nextErrors.modificationReason =
        'Indica el motivo de modificación para conservar la trazabilidad del plan.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const nowIso = new Date().toISOString();
    const record: FuelPlanRecord =
      mode === 'edit' && initialRecord
        ? {
            ...initialRecord,
            codigo: codigo.trim().toUpperCase(),
            nombre: nombre.trim(),
            year: hasDependentRecords ? initialRecord.year : year,
            month: hasDependentRecords ? initialRecord.month : month,
            combustibleId: hasDependentRecords ? initialRecord.combustibleId : combustibleId,
            cantidadPlanificadaLitros: round2(litersNum),
            importePlanificadoCup: round2(cupNum),
            estado,
            observaciones: observaciones.trim(),
            updatedAt: nowIso,
            updatedBy: currentUserLabel,
            modificationHistory: [
              {
                id: `pm-${Date.now()}`,
                changedAt: nowIso,
                changedBy: currentUserLabel,
                motivo: modificationReason.trim(),
                previousLitros: initialRecord.cantidadPlanificadaLitros,
                nextLitros: round2(litersNum),
                previousImporteCup: initialRecord.importePlanificadoCup,
                nextImporteCup: round2(cupNum),
                previousEstado: initialRecord.estado,
                nextEstado: estado,
              },
              ...initialRecord.modificationHistory,
            ],
          }
        : {
            id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            codigo: codigo.trim().toUpperCase(),
            nombre: nombre.trim(),
            year,
            month,
            combustibleId,
            cantidadPlanificadaLitros: round2(litersNum),
            importePlanificadoCup: round2(cupNum),
            estado,
            observaciones: observaciones.trim(),
            modificationHistory: [],
            createdAt: nowIso,
            createdBy: currentUserLabel,
            updatedAt: nowIso,
            updatedBy: currentUserLabel,
          };

    onSave(record, modificationReason.trim() || undefined);
  };

  return (
    <Modal
      open={open}
      title={mode === 'create' ? 'Nuevo plan de combustible' : 'Modificar plan de combustible'}
      subtitle="Vinculado al catálogo de combustibles de Generales y períodos mensuales"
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
            form="dist-plan-form"
            className="rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            {mode === 'create' ? 'Crear plan' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="dist-plan-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {mode === 'edit' && hasDependentRecords && (
          <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
            <p className="leading-relaxed">
              Este plan ya posee asignaciones o distribuciones registradas. Se bloquea el cambio de período y combustible para proteger la integridad histórica; modificar las cantidades planificadas no elimina asignaciones ni altera distribuciones anteriores.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="plan-codigo" className="mb-1 block text-xs font-medium text-slate-700">
              Código del plan <span className="text-red-600">*</span>
            </label>
            <input
              id="plan-codigo"
              type="text"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Ej. PLAN-2026-01-DIESEL"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-800 focus:border-blue-600 focus:outline-none"
            />
            {errors.codigo && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.codigo}</p>
            )}
          </div>

          <div>
            <label htmlFor="plan-estado" className="mb-1 block text-xs font-medium text-slate-700">
              Estado administrativo
            </label>
            <select
              id="plan-estado"
              value={estado}
              onChange={(e) => setEstado(e.target.value as PlanStatus)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              {PLAN_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="plan-nombre" className="mb-1 block text-xs font-medium text-slate-700">
              Nombre / Descripción del plan <span className="text-red-600">*</span>
            </label>
            <input
              id="plan-nombre"
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Plan Operativo Enero 2026 · Diésel"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
            {errors.nombre && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.nombre}</p>
            )}
          </div>

          <div>
            <label htmlFor="plan-year" className="mb-1 block text-xs font-medium text-slate-700">
              Año de vigencia <span className="text-red-600">*</span>
            </label>
            <input
              id="plan-year"
              type="number"
              min={2020}
              max={2100}
              disabled={mode === 'edit' && hasDependentRecords}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 focus:border-blue-600 focus:outline-none"
            />
            {errors.year && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.year}</p>
            )}
          </div>

          <div>
            <label htmlFor="plan-month" className="mb-1 block text-xs font-medium text-slate-700">
              Mes de vigencia <span className="text-red-600">*</span>
            </label>
            <select
              id="plan-month"
              disabled={mode === 'edit' && hasDependentRecords}
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 focus:border-blue-600 focus:outline-none"
            >
              {SPANISH_MONTHS.map((label, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  {label}
                </option>
              ))}
            </select>
            {errors.month && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.month}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="plan-fuel" className="mb-1 block text-xs font-medium text-slate-700">
              Tipo de combustible <span className="text-red-600">*</span>
            </label>
            <select
              id="plan-fuel"
              disabled={mode === 'edit' && hasDependentRecords}
              value={combustibleId}
              onChange={(e) => setCombustibleId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Selecciona un combustible de Generales...</option>
              {catalogs.combustible.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
            {catalogs.combustible.length === 0 && (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                No hay combustibles registrados en Generales. Regístralos primero en Generales → Combustibles.
              </p>
            )}
            {errors.combustibleId && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.combustibleId}</p>
            )}
          </div>

          <div>
            <label htmlFor="plan-litros" className="mb-1 block text-xs font-medium text-slate-700">
              Cantidad planificada (Litros) <span className="text-red-600">*</span>
            </label>
            <input
              id="plan-litros"
              type="number"
              step="0.01"
              min="0.01"
              value={cantidadPlanificadaLitros}
              onChange={(e) => handleLitrosChange(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
            {errors.cantidadPlanificadaLitros && (
              <p className="mt-1 text-[11px] font-medium text-red-600">
                {errors.cantidadPlanificadaLitros}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="plan-importe" className="mb-1 block text-xs font-medium text-slate-700">
              Importe planificado (CUP)
            </label>
            <input
              id="plan-importe"
              type="number"
              step="0.01"
              min="0"
              value={importePlanificadoCup}
              onChange={(e) => setImportePlanificadoCup(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
            {selectedFuel && (
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                Precio ref. ({periodReferenceDate}): {formatMoney(priceInfo.precio)}/L
              </p>
            )}
            {errors.importePlanificadoCup && (
              <p className="mt-1 text-[11px] font-medium text-red-600">
                {errors.importePlanificadoCup}
              </p>
            )}
          </div>

          {mode === 'edit' && (
            <div className="sm:col-span-2">
              <label htmlFor="plan-motivo" className="mb-1 block text-xs font-medium text-slate-700">
                Motivo de la modificación (trazabilidad) <span className="text-red-600">*</span>
              </label>
              <input
                id="plan-motivo"
                type="text"
                value={modificationReason}
                onChange={(e) => setModificationReason(e.target.value)}
                placeholder="Ej. Ampliación aprobada por dirección o ajuste mensual..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
              {errors.modificationReason && (
                <p className="mt-1 text-[11px] font-medium text-red-600">
                  {errors.modificationReason}
                </p>
              )}
            </div>
          )}

          <div className="sm:col-span-2">
            <label htmlFor="plan-obs" className="mb-1 block text-xs font-medium text-slate-700">
              Observaciones
            </label>
            <textarea
              id="plan-obs"
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Criterios o notas del plan..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
