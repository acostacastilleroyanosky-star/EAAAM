import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowLeftRight, Info } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { getApplicableFuelPrice, round2 } from '../../../services/combustibleEngine';
import {
  findApplicablePlanAndAssignment,
  resolveCardRelation,
} from '../../../services/distribucionesEngine';
import type {
  DailyDistributionDetailRecord,
  DistribucionesAuxiliaryCatalogs,
  FuelAssignmentRecord,
  FuelPlanRecord,
} from '../../../types/distribuciones';
import type { GeneralesCatalogState } from '../../../types/generales';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';

interface DailyDetailFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  fecha: string;
  initialRecord: DailyDistributionDetailRecord | null;
  distributionId: string;
  catalogs: GeneralesCatalogState;
  auxiliary: DistribucionesAuxiliaryCatalogs;
  plans: FuelPlanRecord[];
  assignments: FuelAssignmentRecord[];
  currentUserLabel: string;
  onClose: () => void;
  onSave: (record: DailyDistributionDetailRecord) => void;
}

export function DailyDetailFormModal({
  open,
  mode,
  fecha,
  initialRecord,
  distributionId,
  catalogs,
  auxiliary,
  plans,
  assignments,
  currentUserLabel,
  onClose,
  onSave,
}: DailyDetailFormModalProps) {
  const [tarjetaId, setTarjetaId] = useState('');
  const [numeroComprobante, setNumeroComprobante] = useState('');
  const [planLitros, setPlanLitros] = useState('');
  const [litros, setLitros] = useState('');
  const [importeCup, setImporteCup] = useState('');
  const [lastEdited, setLastEdited] = useState<'importe' | 'litros'>('importe');
  const [observaciones, setObservaciones] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});

    if (mode === 'edit' && initialRecord) {
      setTarjetaId(initialRecord.tarjetaId);
      setNumeroComprobante(initialRecord.numeroComprobante);
      setPlanLitros(String(initialRecord.planLitros));
      setLitros(String(initialRecord.litros));
      setImporteCup(String(initialRecord.importeCup));
      setLastEdited('litros');
      setObservaciones(initialRecord.observaciones);
      return;
    }

    setTarjetaId('');
    setNumeroComprobante('');
    setPlanLitros('');
    setLitros('');
    setImporteCup('');
    setLastEdited('importe');
    setObservaciones('');
  }, [open, mode, initialRecord]);

  const selectedCard = useMemo(
    () => catalogs.tarjetas.find((t) => t.id === tarjetaId),
    [catalogs.tarjetas, tarjetaId]
  );

  const cardRelation = useMemo(
    () =>
      selectedCard ? resolveCardRelation(selectedCard, catalogs, auxiliary) : null,
    [selectedCard, catalogs, auxiliary]
  );

  const selectedFuel = useMemo(
    () =>
      selectedCard
        ? catalogs.combustible.find((c) => c.id === selectedCard.combustibleId)
        : undefined,
    [catalogs.combustible, selectedCard]
  );

  const priceInfo = useMemo(
    () => getApplicableFuelPrice(selectedFuel, fecha),
    [selectedFuel, fecha]
  );

  const year = Number(fecha.slice(0, 4)) || new Date().getFullYear();
  const month = Number(fecha.slice(5, 7)) || 1;

  const applicableLinks = useMemo(() => {
    if (!selectedCard) return { plan: null, assignment: null };
    return findApplicablePlanAndAssignment({
      year,
      month,
      combustibleId: selectedCard.combustibleId,
      tarjetaId: selectedCard.id,
      plans,
      assignments,
    });
  }, [selectedCard, year, month, plans, assignments]);

  useEffect(() => {
    if (!open || mode !== 'create' || !selectedCard) return;
    if (applicableLinks.assignment) {
      setPlanLitros(String(applicableLinks.assignment.cantidadAsignadaLitros));
    } else {
      setPlanLitros('0');
    }
  }, [open, mode, selectedCard, applicableLinks.assignment]);

  const handleImporteChange = (val: string) => {
    setImporteCup(val);
    setLastEdited('importe');
    const imp = Number(val);
    if (val === '' || Number.isNaN(imp) || imp < 0) {
      setLitros('');
      return;
    }
    if (priceInfo.precio > 0) {
      setLitros(String(round2(imp / priceInfo.precio)));
    }
  };

  const handleLitrosChange = (val: string) => {
    setLitros(val);
    setLastEdited('litros');
    const l = Number(val);
    if (val === '' || Number.isNaN(l) || l < 0) {
      setImporteCup('');
      return;
    }
    if (priceInfo.precio > 0) {
      setImporteCup(String(round2(l * priceInfo.precio)));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!fecha) nextErrors.fecha = 'La distribución debe tener fecha.';
    if (!selectedCard || !cardRelation) {
      nextErrors.tarjetaId = 'Selecciona una tarjeta registrada en Generales.';
    }
    if (selectedCard && !selectedFuel) {
      nextErrors.tarjetaId = 'La tarjeta no tiene un combustible válido en Generales.';
    }
    if (selectedFuel && priceInfo.precio <= 0) {
      nextErrors.importeCup =
        'No existe precio histórico válido para este combustible en la fecha seleccionada. Configura el precio en Generales antes de calcular.';
    }

    const numLitros = Number(litros);
    const numImporte = Number(importeCup);
    const numPlan = Number(planLitros || 0);

    if (litros === '' || Number.isNaN(numLitros) || numLitros <= 0) {
      nextErrors.litros = 'Los litros distribuidos deben ser mayores que 0.';
    }
    if (importeCup === '' || Number.isNaN(numImporte) || numImporte < 0) {
      nextErrors.importeCup = 'El importe en CUP debe ser un número no negativo.';
    }
    if (Number.isNaN(numPlan) || numPlan < 0) {
      nextErrors.planLitros = 'El valor de plan no puede ser negativo.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!selectedCard || !cardRelation) return;

    const nowIso = new Date().toISOString();
    const record: DailyDistributionDetailRecord = {
      id:
        mode === 'edit' && initialRecord
          ? initialRecord.id
          : `det-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      distributionId,
      fecha,
      tarjetaId: selectedCard.id,
      numeroTarjetaSnapshot: String(selectedCard.numeroTarjeta),
      vehiculoId: cardRelation.vehiculoId,
      choferId: cardRelation.choferId,
      combustibleId: selectedCard.combustibleId,
      planId: applicableLinks.plan?.id ?? initialRecord?.planId ?? null,
      assignmentId: applicableLinks.assignment?.id ?? initialRecord?.assignmentId ?? null,
      sourceMovementId: initialRecord?.sourceMovementId ?? null,
      numeroComprobante: numeroComprobante.trim().toUpperCase(),
      origen: initialRecord?.origen ?? 'registro_manual',
      planLitros: round2(numPlan),
      litros: round2(numLitros),
      precioAplicado: round2(priceInfo.precio),
      importeCup: round2(numImporte),
      observaciones: observaciones.trim(),
      createdAt: mode === 'edit' && initialRecord ? initialRecord.createdAt : nowIso,
      createdBy:
        mode === 'edit' && initialRecord
          ? initialRecord.createdBy
          : currentUserLabel,
      updatedAt: nowIso,
      updatedBy: currentUserLabel,
    };

    onSave(record);
  };

  return (
    <Modal
      open={open}
      title={
        mode === 'create'
          ? 'Registrar operación en distribución diaria'
          : 'Editar operación de distribución'
      }
      subtitle={`Fecha de distribución: ${fecha} · Conserva trazabilidad individual por tarjeta`}
      onClose={onClose}
      maxWidthClass="max-w-xl"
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
            form="dist-daily-detail-form"
            className="rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            {mode === 'create' ? 'Agregar operación' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="dist-daily-detail-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="det-tarjeta" className="mb-1 block text-xs font-medium text-slate-700">
            Tarjeta <span className="text-red-600">*</span>
          </label>
          <select
            id="det-tarjeta"
            value={tarjetaId}
            onChange={(e) => setTarjetaId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="">Selecciona una tarjeta registrada en Generales...</option>
            {catalogs.tarjetas.map((t) => {
              const rel = resolveCardRelation(t, catalogs, auxiliary);
              return (
                <option key={t.id} value={t.id}>
                  {rel.numeroTarjeta} · {rel.combustibleNombre} · {rel.matricula} ({rel.responsable})
                </option>
              );
            })}
          </select>
          {errors.tarjetaId && (
            <p className="mt-1 text-[11px] font-medium text-red-600">{errors.tarjetaId}</p>
          )}
        </div>

        {cardRelation && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div>
                <span className="text-[11px] text-slate-500">Responsable: </span>
                <strong className="text-slate-900">{cardRelation.responsable}</strong>
              </div>
              <div>
                <span className="text-[11px] text-slate-500">Chapa: </span>
                <strong className="font-mono text-slate-900">{cardRelation.matricula}</strong>
              </div>
              <div>
                <span className="text-[11px] text-slate-500">Combustible: </span>
                <strong className="text-slate-900">{cardRelation.combustibleNombre}</strong>
              </div>
            </div>
            {applicableLinks.plan && (
              <p className="mt-1.5 font-mono text-[11px] text-[#1E3A5F]">
                Plan aplicable: {applicableLinks.plan.codigo} · Asignado:{' '}
                {formatNumber(applicableLinks.assignment?.cantidadAsignadaLitros ?? 0)} L
              </p>
            )}
            {cardRelation.warnings.length > 0 && (
              <div className="mt-2 flex items-start gap-1.5 text-[11px] text-amber-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                <span>{cardRelation.warnings.join(' ')}</span>
              </div>
            )}
          </div>
        )}

        {selectedFuel && (
          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
            <span>
              {priceInfo.precio <= 0 ? (
                <strong className="text-red-700">
                  Sin precio histórico aplicable para {fecha}. Registra el precio en Generales.
                </strong>
              ) : (
                <>
                  Fórmula: <span className="font-mono">Litros = Importe / Precio ({formatMoney(priceInfo.precio)}/L vigente el {fecha})</span>
                  {priceInfo.isFallback ? ' [tarifa de respaldo más antigua]' : ''}
                </>
              )}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="det-comprobante" className="mb-1 block text-xs font-medium text-slate-700">
              Comprobante / Referencia
            </label>
            <input
              id="det-comprobante"
              type="text"
              value={numeroComprobante}
              onChange={(e) => setNumeroComprobante(e.target.value)}
              placeholder="Ej. CP-2026-001"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-800 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="det-plan" className="mb-1 block text-xs font-medium text-slate-700">
              Plan asignado ref. (L)
            </label>
            <input
              id="det-plan"
              type="number"
              step="0.01"
              min="0"
              value={planLitros}
              onChange={(e) => setPlanLitros(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
            {errors.planLitros && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.planLitros}</p>
            )}
          </div>

          <div>
            <label htmlFor="det-importe" className="mb-1 flex items-center gap-1 text-xs font-medium text-slate-700">
              <span>Importe en CUP ($)</span>
              <ArrowLeftRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
            </label>
            <input
              id="det-importe"
              type="number"
              step="0.01"
              min="0"
              value={importeCup}
              onChange={(e) => handleImporteChange(e.target.value)}
              placeholder="0.00"
              className={`w-full rounded-lg border px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none ${
                lastEdited === 'importe' ? 'border-blue-300 bg-blue-50/20' : 'border-slate-300 bg-white'
              }`}
            />
            {errors.importeCup && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.importeCup}</p>
            )}
          </div>

          <div>
            <label htmlFor="det-litros" className="mb-1 block text-xs font-medium text-slate-700">
              Litros distribuidos (L) <span className="text-red-600">*</span>
            </label>
            <input
              id="det-litros"
              type="number"
              step="0.01"
              min="0.01"
              value={litros}
              onChange={(e) => handleLitrosChange(e.target.value)}
              placeholder="0.00"
              className={`w-full rounded-lg border px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none ${
                lastEdited === 'litros' ? 'border-blue-300 bg-blue-50/20' : 'border-slate-300 bg-white'
              }`}
            />
            {errors.litros && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.litros}</p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="det-obs" className="mb-1 block text-xs font-medium text-slate-700">
            Observaciones de la operación
          </label>
          <textarea
            id="det-obs"
            rows={2}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Notas específicas de esta entrega..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </form>
    </Modal>
  );
}
