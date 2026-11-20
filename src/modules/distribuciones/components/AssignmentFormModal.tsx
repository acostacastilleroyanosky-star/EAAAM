import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, CreditCard, Info } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { getApplicableFuelPrice, round2 } from '../../../services/combustibleEngine';
import {
  resolveCardRelation,
  SPANISH_MONTHS,
} from '../../../services/distribucionesEngine';
import type {
  AssignmentStatus,
  DistribucionesAuxiliaryCatalogs,
  FuelAssignmentRecord,
  FuelPlanRecord,
} from '../../../types/distribuciones';
import type { GeneralesCatalogState } from '../../../types/generales';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';

interface AssignmentFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialRecord: FuelAssignmentRecord | null;
  plans: FuelPlanRecord[];
  existingAssignments: FuelAssignmentRecord[];
  catalogs: GeneralesCatalogState;
  auxiliary: DistribucionesAuxiliaryCatalogs;
  currentUserLabel: string;
  onClose: () => void;
  onSave: (record: FuelAssignmentRecord) => void;
}

export function AssignmentFormModal({
  open,
  mode,
  initialRecord,
  plans,
  existingAssignments,
  catalogs,
  auxiliary,
  currentUserLabel,
  onClose,
  onSave,
}: AssignmentFormModalProps) {
  const [planId, setPlanId] = useState('');
  const [tarjetaId, setTarjetaId] = useState('');
  const [cantidadAsignadaLitros, setCantidadAsignadaLitros] = useState('');
  const [importeAsignadoCup, setImporteAsignadoCup] = useState('');
  const [estado, setEstado] = useState<AssignmentStatus>('Activa');
  const [observaciones, setObservaciones] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});

    if (mode === 'edit' && initialRecord) {
      setPlanId(initialRecord.planId);
      setTarjetaId(initialRecord.tarjetaId);
      setCantidadAsignadaLitros(String(initialRecord.cantidadAsignadaLitros));
      setImporteAsignadoCup(String(initialRecord.importeAsignadoCup));
      setEstado(initialRecord.estado);
      setObservaciones(initialRecord.observaciones);
      return;
    }

    const firstPlan = plans.find((p) => p.estado !== 'Anulado') ?? plans[0];
    setPlanId(firstPlan?.id ?? '');
    setTarjetaId('');
    setCantidadAsignadaLitros('');
    setImporteAsignadoCup('');
    setEstado('Activa');
    setObservaciones('');
  }, [open, mode, initialRecord, plans]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === planId),
    [plans, planId]
  );

  const selectedCard = useMemo(
    () => catalogs.tarjetas.find((t) => t.id === tarjetaId),
    [catalogs.tarjetas, tarjetaId]
  );

  const cardRelation = useMemo(
    () =>
      selectedCard ? resolveCardRelation(selectedCard, catalogs, auxiliary) : null,
    [selectedCard, catalogs, auxiliary]
  );

  const selectedFuel = useMemo(() => {
    const id = selectedPlan?.combustibleId || selectedCard?.combustibleId || '';
    return catalogs.combustible.find((c) => c.id === id);
  }, [catalogs.combustible, selectedPlan, selectedCard]);

  const planPeriodDate = selectedPlan
    ? `${selectedPlan.year}-${String(selectedPlan.month).padStart(2, '0')}-01`
    : new Date().toISOString().slice(0, 10);

  const priceInfo = useMemo(
    () => getApplicableFuelPrice(selectedFuel, planPeriodDate),
    [selectedFuel, planPeriodDate]
  );

  const planRemainingLitros = useMemo(() => {
    if (!selectedPlan) return 0;
    const otherAssigned = existingAssignments
      .filter((a) => a.planId === selectedPlan.id && a.id !== initialRecord?.id)
      .reduce((acc, a) => acc + a.cantidadAsignadaLitros, 0);
    return round2(selectedPlan.cantidadPlanificadaLitros - otherAssigned);
  }, [selectedPlan, existingAssignments, initialRecord]);

  const handleLitrosChange = (raw: string) => {
    setCantidadAsignadaLitros(raw);
    const num = Number(raw);
    if (raw === '' || Number.isNaN(num) || num < 0) {
      setImporteAsignadoCup('');
      return;
    }
    if (priceInfo.precio > 0) {
      setImporteAsignadoCup(String(round2(num * priceInfo.precio)));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!planId || !selectedPlan) {
      nextErrors.planId = 'Selecciona un plan de combustible vigente.';
    }
    if (!tarjetaId || !selectedCard || !cardRelation) {
      nextErrors.tarjetaId = 'Selecciona una tarjeta registrada en Generales.';
    }
    if (
      selectedPlan &&
      selectedCard &&
      selectedPlan.combustibleId !== selectedCard.combustibleId
    ) {
      nextErrors.tarjetaId =
        'El tipo de combustible de la tarjeta no coincide con el combustible del plan seleccionado.';
    }

    const duplicated = existingAssignments.some(
      (a) =>
        a.id !== initialRecord?.id &&
        a.planId === planId &&
        a.tarjetaId === tarjetaId
    );
    if (duplicated) {
      nextErrors.tarjetaId = `La tarjeta ${cardRelation?.numeroTarjeta ?? ''} ya tiene una asignación en este plan. Edita el registro existente.`;
    }

    const litersNum = Number(cantidadAsignadaLitros);
    const cupNum = Number(importeAsignadoCup || 0);
    if (cantidadAsignadaLitros === '' || Number.isNaN(litersNum) || litersNum <= 0) {
      nextErrors.cantidadAsignadaLitros = 'La cantidad asignada en litros debe ser mayor que 0.';
    }
    if (Number.isNaN(cupNum) || cupNum < 0) {
      nextErrors.importeAsignadoCup = 'El importe asignado no puede ser negativo.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!selectedPlan || !selectedCard || !cardRelation) return;

    const nowIso = new Date().toISOString();
    const record: FuelAssignmentRecord = {
      id:
        mode === 'edit' && initialRecord
          ? initialRecord.id
          : `asg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      planId: selectedPlan.id,
      year: selectedPlan.year,
      month: selectedPlan.month,
      tarjetaId: selectedCard.id,
      numeroTarjetaSnapshot: String(selectedCard.numeroTarjeta),
      vehiculoId: cardRelation.vehiculoId,
      choferId: cardRelation.choferId,
      combustibleId: selectedCard.combustibleId,
      area: cardRelation.area,
      cantidadAsignadaLitros: round2(litersNum),
      importeAsignadoCup: round2(cupNum),
      estado,
      observaciones: observaciones.trim(),
      createdAt:
        mode === 'edit' && initialRecord ? initialRecord.createdAt : nowIso,
      createdBy:
        mode === 'edit' && initialRecord
          ? initialRecord.createdBy
          : currentUserLabel,
      updatedAt: nowIso,
      updatedBy: currentUserLabel,
    };

    onSave(record);
  };

  const willExceedPlan =
    selectedPlan &&
    cantidadAsignadaLitros !== '' &&
    Number(cantidadAsignadaLitros) > planRemainingLitros + 0.01;

  return (
    <Modal
      open={open}
      title={mode === 'create' ? 'Nueva asignación de combustible' : 'Editar asignación'}
      subtitle="Relación directa con Planes y datos maestros de Generales (Tarjetas, Vehículos, Choferes)"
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
            form="dist-assignment-form"
            className="rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            {mode === 'create' ? 'Registrar asignación' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="dist-assignment-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="asg-plan" className="mb-1 block text-xs font-medium text-slate-700">
              Plan de combustible <span className="text-red-600">*</span>
            </label>
            <select
              id="asg-plan"
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Selecciona un plan...</option>
              {plans.map((p) => {
                const fuel = catalogs.combustible.find((c) => c.id === p.combustibleId);
                return (
                  <option key={p.id} value={p.id}>
                    {p.codigo} · {SPANISH_MONTHS[p.month - 1]} {p.year} ·{' '}
                    {fuel?.nombre ?? 'Combustible'} · Plan: {formatNumber(p.cantidadPlanificadaLitros)} L
                  </option>
                );
              })}
            </select>
            {selectedPlan && (
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                Período: {SPANISH_MONTHS[selectedPlan.month - 1]} {selectedPlan.year} · Saldo disponible por asignar:{' '}
                <strong className={planRemainingLitros < 0 ? 'text-red-700' : 'text-slate-800'}>
                  {formatNumber(planRemainingLitros)} L
                </strong>
              </p>
            )}
            {errors.planId && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.planId}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="asg-tarjeta" className="mb-1 block text-xs font-medium text-slate-700">
              Tarjeta de combustible (texto exacto con ceros iniciales) <span className="text-red-600">*</span>
            </label>
            <select
              id="asg-tarjeta"
              value={tarjetaId}
              onChange={(e) => setTarjetaId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Selecciona una tarjeta de Generales...</option>
              {catalogs.tarjetas.map((t) => {
                const rel = resolveCardRelation(t, catalogs, auxiliary);
                return (
                  <option key={t.id} value={t.id}>
                    {rel.numeroTarjeta} · {rel.combustibleNombre} · {rel.matricula} ({rel.responsable}) [{rel.tarjetaEstado}]
                  </option>
                );
              })}
            </select>
            {errors.tarjetaId && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.tarjetaId}</p>
            )}
          </div>
        </div>

        {/* Datos autocompletados automáticamente desde Generales */}
        {cardRelation && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#162B49]">
              <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
              Datos vinculados automáticamente desde Generales
            </div>
            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-[11px] text-slate-500">Número de tarjeta</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {cardRelation.numeroTarjeta}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Matrícula / Chapa</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {cardRelation.matricula}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Combustible</dt>
                <dd className="font-medium text-slate-900">{cardRelation.combustibleNombre}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Vehículo / Equipo</dt>
                <dd className="font-medium text-slate-900">{cardRelation.equipo}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Responsable / Chofer</dt>
                <dd className="font-medium text-slate-900">{cardRelation.responsable}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Área</dt>
                <dd className="font-medium text-slate-900">{cardRelation.area}</dd>
              </div>
            </dl>

            {cardRelation.warnings.length > 0 && (
              <div className="mt-3 space-y-1 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                {cardRelation.warnings.map((w) => (
                  <div key={w} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div>
            <label htmlFor="asg-litros" className="mb-1 block text-xs font-medium text-slate-700">
              Cantidad asignada (L) <span className="text-red-600">*</span>
            </label>
            <input
              id="asg-litros"
              type="number"
              step="0.01"
              min="0.01"
              value={cantidadAsignadaLitros}
              onChange={(e) => handleLitrosChange(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
            {errors.cantidadAsignadaLitros && (
              <p className="mt-1 text-[11px] font-medium text-red-600">
                {errors.cantidadAsignadaLitros}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="asg-importe" className="mb-1 block text-xs font-medium text-slate-700">
              Importe estimado (CUP)
            </label>
            <input
              id="asg-importe"
              type="number"
              step="0.01"
              min="0"
              value={importeAsignadoCup}
              onChange={(e) => setImporteAsignadoCup(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
            {selectedFuel && (
              <p className="mt-1 font-mono text-[10px] text-slate-500">
                Tarifa: {formatMoney(priceInfo.precio)}/L
              </p>
            )}
          </div>

          <div>
            <label htmlFor="asg-estado" className="mb-1 block text-xs font-medium text-slate-700">
              Estado
            </label>
            <select
              id="asg-estado"
              value={estado}
              onChange={(e) => setEstado(e.target.value as AssignmentStatus)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="Activa">Activa</option>
              <option value="Suspendida">Suspendida</option>
              <option value="Completada">Completada</option>
            </select>
          </div>
        </div>

        {willExceedPlan && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              La cantidad ingresada supera el saldo disponible por asignar del plan ({formatNumber(planRemainingLitros)} L). Verifica si corresponde ajustar el plan o la asignación.
            </span>
          </div>
        )}

        <div>
          <label htmlFor="asg-obs" className="mb-1 block text-xs font-medium text-slate-700">
            Observaciones
          </label>
          <textarea
            id="asg-obs"
            rows={2}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Notas sobre la asignación..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </form>
    </Modal>
  );
}
