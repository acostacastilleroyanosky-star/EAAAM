import { useState, useMemo } from 'react';
import {
  CalendarRange,
  ClipboardList,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Save,
  Loader2,
  Trash2,
  Eye,
  Plus,
  Edit2,
  PlusCircle,
  Pencil,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  PRESET_DESGLOSES_MENSUALES,
  PRESET_PLANES_MENSUALES_ENE_OCT,
} from '../../../data/electricidadPlanesPreset';
import {
  computeElectricidadPlanReconciliation,
  getDaysInMonth,
  round2,
} from '../../../services/electricidadEngine';
import type {
  ElectricidadPlanMensualRecord,
  ElectricidadPlanServicioRecord,
} from '../../../types/electricidad';
import type { ServicioElectricoRecord } from '../../../types/generales';
import { formatNumber } from '../../../utils/numberFormat';

interface PlanesElectricosViewProps {
  services: ServicioElectricoRecord[];
  monthlyPlans: ElectricidadPlanMensualRecord[];
  servicePlans: ElectricidadPlanServicioRecord[];
  readOnly?: boolean;
  currentUserLabel: string;
  onSavePlanMonth: (params: {
    monthlyPlan: ElectricidadPlanMensualRecord;
    serviceAllocations: ElectricidadPlanServicioRecord[];
  }) => Promise<boolean>;
  onSaveMonthlyPlansBulk: (plans: ElectricidadPlanMensualRecord[]) => Promise<boolean>;
  onDeletePlanMonth: (
    planMensualId: string,
    serviceIdsToDelete: string[],
    periodLabel: string
  ) => Promise<boolean>;
  onGoToBitacora: () => void;
  onGoToAutolecturas: () => void;
  onGoToMasterCatalog: () => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

const MONTHS_LIST = [
  { month: 1, label: 'Enero', defaultAssigned: 225000 },
  { month: 2, label: 'Febrero', defaultAssigned: 176581 },
  { month: 3, label: 'Marzo', defaultAssigned: 172500 },
  { month: 4, label: 'Abril', defaultAssigned: 172500 },
  { month: 5, label: 'Mayo', defaultAssigned: 140000 },
  { month: 6, label: 'Junio', defaultAssigned: 144677 },
  { month: 7, label: 'Julio', defaultAssigned: 140000 },
  { month: 8, label: 'Agosto', defaultAssigned: 161000 },
  { month: 9, label: 'Septiembre', defaultAssigned: 120000 },
  { month: 10, label: 'Octubre', defaultAssigned: 120000 },
  { month: 11, label: 'Noviembre', defaultAssigned: 0 },
  { month: 12, label: 'Diciembre', defaultAssigned: 0 },
];

export function PlanesElectricosView({
  services,
  monthlyPlans,
  servicePlans,
  readOnly = false,
  currentUserLabel,
  onSavePlanMonth,
  onSaveMonthlyPlansBulk,
  onDeletePlanMonth,
  onGoToBitacora,
  onGoToAutolecturas,
  onGoToMasterCatalog,
  onNotify,
}: PlanesElectricosViewProps) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [expandedMonths, setExpandedMonths] = useState<Record<number, boolean>>({ 1: true });
  const [savingMonthKey, setSavingMonthKey] = useState<string | null>(null);
  const [savingBulk, setSavingBulk] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<ElectricidadPlanMensualRecord | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  // Modal para añadir/editar servicio individual
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [editMonth, setEditMonth] = useState<number>(1);
  const [editServicioId, setEditServicioId] = useState<string>('');
  const [editPlanDia, setEditPlanDia] = useState<string>('');
  const [editPlanPico, setEditPlanPico] = useState<string>('');
  const [editObservaciones, setEditObservaciones] = useState<string>('');
  const [savingService, setSavingService] = useState<boolean>(false);

  // Modal para editar el Total Asignado del Mes
  const [editMonthModalOpen, setEditMonthModalOpen] = useState<boolean>(false);
  const [targetMonthForEdit, setTargetMonthForEdit] = useState<number>(1);
  const [targetMonthAssignedInput, setTargetMonthAssignedInput] = useState<string>('');
  const [savingMonthTotal, setSavingMonthTotal] = useState<boolean>(false);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([currentYear]);
    monthlyPlans.forEach((p) => years.add(p.year));
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, monthlyPlans]);

  const toggleMonthExpand = (month: number) => {
    setExpandedMonths((prev) => ({ ...prev, [month]: !prev[month] }));
  };

  const handleOpenEditMonthTotal = (month: number, currentAssigned: number) => {
    setTargetMonthForEdit(month);
    setTargetMonthAssignedInput(String(currentAssigned || ''));
    setEditMonthModalOpen(true);
  };

  const handleSaveMonthTotal = async () => {
    if (readOnly || savingMonthTotal) return;
    const val = Number(targetMonthAssignedInput.replace(/,/g, '').trim());
    if (!Number.isFinite(val) || val < 0) {
      onNotify('Valor inválido', 'El plan mensual asignado debe ser un número mayor o igual a 0.', 'error');
      return;
    }

    setSavingMonthTotal(true);
    try {
      const nowIso = new Date().toISOString();
      const cleanUser = currentUserLabel.trim() || 'Usuario EAAAM';
      const monthPadded = String(targetMonthForEdit).padStart(2, '0');
      const existingMonthly =
        monthlyPlans.find((p) => p.year === selectedYear && p.month === targetMonthForEdit) ?? null;
      const planMensualId = existingMonthly?.id || `eplan-${selectedYear}-${monthPadded}`;

      const monthlyPlan: ElectricidadPlanMensualRecord = {
        id: planMensualId,
        year: selectedYear,
        month: targetMonthForEdit,
        planMensualAsignado: round2(val),
        organismo: existingMonthly?.organismo || 'Organismo Superior',
        observaciones: existingMonthly?.observaciones || '',
        createdAt: existingMonthly?.createdAt || nowIso,
        createdBy: existingMonthly?.createdBy || cleanUser,
        updatedAt: nowIso,
        updatedBy: cleanUser,
      };

      const existingRows = servicePlans.filter(
        (sp) => sp.year === selectedYear && sp.month === targetMonthForEdit
      );
      const serviceAllocations: ElectricidadPlanServicioRecord[] = existingRows.length > 0
        ? existingRows
        : services.map((svc) => ({
            id: `eplansvc-${selectedYear}-${monthPadded}-${svc.id}`,
            planMensualId,
            servicioId: svc.id,
            year: selectedYear,
            month: targetMonthForEdit,
            planDia: 0,
            planPico: 0,
            planTotal: 0,
            observaciones: '',
            updatedAt: nowIso,
            updatedBy: cleanUser,
          }));

      const ok = await onSavePlanMonth({ monthlyPlan, serviceAllocations });
      if (ok) {
        onNotify(
          'Plan mensual actualizado',
          `Se actualizó el plan asignado de ${MONTHS_LIST.find((m) => m.month === targetMonthForEdit)?.label} ${selectedYear} a ${formatNumber(val)} kWh.`,
          'success'
        );
        setEditMonthModalOpen(false);
      }
    } finally {
      setSavingMonthTotal(false);
    }
  };

  const handleOpenEditService = (
    month: number,
    servicioId: string,
    currentDia: number,
    currentPico: number,
    currentObs: string
  ) => {
    setEditMonth(month);
    setEditServicioId(servicioId);
    setEditPlanDia(String(currentDia || ''));
    setEditPlanPico(String(currentPico || ''));
    setEditObservaciones(currentObs || '');
    setEditModalOpen(true);
  };

  const handleSaveSingleServiceAllocation = async () => {
    if (readOnly || savingService) return;
    const diaNum = Number(editPlanDia.replace(/,/g, '').trim()) || 0;
    const picoNum = Number(editPlanPico.replace(/,/g, '').trim()) || 0;
    if (diaNum < 0 || picoNum < 0) {
      onNotify('Valores inválidos', 'Los planes de día y pico deben ser números mayores o iguales a 0.', 'error');
      return;
    }

    setSavingService(true);
    try {
      const nowIso = new Date().toISOString();
      const cleanUser = currentUserLabel.trim() || 'Usuario EAAAM';
      const monthPadded = String(editMonth).padStart(2, '0');
      const existingMonthly =
        monthlyPlans.find((p) => p.year === selectedYear && p.month === editMonth) ?? null;
      const planMensualId = existingMonthly?.id || `eplan-${selectedYear}-${monthPadded}`;

      const defaultTotal = MONTHS_LIST.find((m) => m.month === editMonth)?.defaultAssigned ?? 0;
      const presetMonthData = PRESET_DESGLOSES_MENSUALES[editMonth];
      const assigned = existingMonthly
        ? existingMonthly.planMensualAsignado
        : presetMonthData
          ? presetMonthData.planMensualAsignado
          : defaultTotal || 100000;

      const monthlyPlan: ElectricidadPlanMensualRecord = {
        id: planMensualId,
        year: selectedYear,
        month: editMonth,
        planMensualAsignado: assigned,
        organismo: existingMonthly?.organismo || 'Organismo Superior',
        observaciones: existingMonthly?.observaciones || '',
        createdAt: existingMonthly?.createdAt || nowIso,
        createdBy: existingMonthly?.createdBy || cleanUser,
        updatedAt: nowIso,
        updatedBy: cleanUser,
      };

      const existingRows = servicePlans.filter(
        (sp) => sp.year === selectedYear && sp.month === editMonth
      );
      const serviceMap = new Map<string, ElectricidadPlanServicioRecord>();
      existingRows.forEach((r) => serviceMap.set(r.servicioId, r));

      const totalNew = round2(diaNum + picoNum);
      serviceMap.set(editServicioId, {
        id: `eplansvc-${selectedYear}-${monthPadded}-${editServicioId}`,
        planMensualId,
        servicioId: editServicioId,
        year: selectedYear,
        month: editMonth,
        planDia: diaNum,
        planPico: picoNum,
        planTotal: totalNew,
        observaciones: editObservaciones.trim(),
        updatedAt: nowIso,
        updatedBy: cleanUser,
      });

      const serviceAllocations: ElectricidadPlanServicioRecord[] = services.map((svc) => {
        const found = serviceMap.get(svc.id);
        if (found) return found;
        return {
          id: `eplansvc-${selectedYear}-${monthPadded}-${svc.id}`,
          planMensualId,
          servicioId: svc.id,
          year: selectedYear,
          month: editMonth,
          planDia: 0,
          planPico: 0,
          planTotal: 0,
          observaciones: '',
          updatedAt: nowIso,
          updatedBy: cleanUser,
        };
      });

      const ok = await onSavePlanMonth({ monthlyPlan, serviceAllocations });
      if (ok) {
        onNotify(
          'Servicio actualizado',
          `Plan de ${MONTHS_LIST.find((m) => m.month === editMonth)?.label} actualizado para el servicio.`,
          'success'
        );
        setEditModalOpen(false);
      }
    } finally {
      setSavingService(false);
    }
  };

  const handleRegisterPresetMonth = async (month: number) => {
    if (readOnly || savingMonthKey) return;
    const presetMonthData = PRESET_DESGLOSES_MENSUALES[month];
    const defaultTotal = MONTHS_LIST.find((m) => m.month === month)?.defaultAssigned ?? 0;
    const assigned = presetMonthData ? presetMonthData.planMensualAsignado : defaultTotal;

    if (assigned <= 0) {
      onNotify(
        'Plan mensual requerido',
        `No hay un total predefinido para ${MONTHS_LIST.find((m) => m.month === month)?.label}. Configura el total primero.`,
        'warning'
      );
      return;
    }

    setSavingMonthKey(`month-${month}`);
    try {
      const nowIso = new Date().toISOString();
      const cleanUser = currentUserLabel.trim() || 'Usuario EAAAM';
      const monthPadded = String(month).padStart(2, '0');
      const existingMonthly =
        monthlyPlans.find((p) => p.year === selectedYear && p.month === month) ?? null;
      const planMensualId = existingMonthly?.id || `eplan-${selectedYear}-${monthPadded}`;

      const monthlyPlan: ElectricidadPlanMensualRecord = {
        id: planMensualId,
        year: selectedYear,
        month,
        planMensualAsignado: assigned,
        organismo: existingMonthly?.organismo || 'Organismo Superior',
        observaciones: existingMonthly?.observaciones || '',
        createdAt: existingMonthly?.createdAt || nowIso,
        createdBy: existingMonthly?.createdBy || cleanUser,
        updatedAt: nowIso,
        updatedBy: cleanUser,
      };

      const presetItemsMap = new Map<string, { planDia: number; planPico: number }>();
      if (presetMonthData) {
        presetMonthData.items.forEach((item) => {
          const match = services.find(
            (s) => s.nombreServicio.trim().toLowerCase() === item.servicioNombre.trim().toLowerCase()
          );
          if (match) {
            presetItemsMap.set(match.id, { planDia: item.planDia, planPico: item.planPico });
          }
        });
      }

      const serviceAllocations: ElectricidadPlanServicioRecord[] = services.map((svc) => {
        const alloc = presetItemsMap.get(svc.id) ?? { planDia: 0, planPico: 0 };
        const prevSvc = servicePlans.find(
          (sp) => sp.planMensualId === planMensualId && sp.servicioId === svc.id
        );
        return {
          id: `eplansvc-${selectedYear}-${monthPadded}-${svc.id}`,
          planMensualId,
          servicioId: svc.id,
          year: selectedYear,
          month,
          planDia: alloc.planDia,
          planPico: alloc.planPico,
          planTotal: round2(alloc.planDia + alloc.planPico),
          observaciones: prevSvc?.observaciones ?? '',
          updatedAt: nowIso,
          updatedBy: cleanUser,
        };
      });

      const ok = await onSavePlanMonth({ monthlyPlan, serviceAllocations });
      if (ok) {
        onNotify(
          `Plan de ${MONTHS_LIST.find((m) => m.month === month)?.label} registrado`,
          `Se guardó correctamente en Firestore el plan y su desglose para ${services.length} servicios.`,
          'success'
        );
        setExpandedMonths((prev) => ({ ...prev, [month]: true }));
      }
    } finally {
      setSavingMonthKey(null);
    }
  };

  const handleRegisterAllRemaining = async () => {
    if (readOnly || savingBulk) return;
    setSavingBulk(true);
    try {
      const nowIso = new Date().toISOString();
      const cleanUser = currentUserLabel.trim() || 'Usuario EAAAM';
      const recordsToSave: ElectricidadPlanMensualRecord[] = [];

      for (const mInfo of MONTHS_LIST) {
        const existing = monthlyPlans.find(
          (p) => p.year === selectedYear && p.month === mInfo.month
        );
        if (!existing && mInfo.defaultAssigned > 0) {
          const monthPadded = String(mInfo.month).padStart(2, '0');
          recordsToSave.push({
            id: `eplan-${selectedYear}-${monthPadded}`,
            year: selectedYear,
            month: mInfo.month,
            planMensualAsignado: mInfo.defaultAssigned,
            organismo: 'Organismo Superior',
            observaciones: '',
            createdAt: nowIso,
            createdBy: cleanUser,
            updatedAt: nowIso,
            updatedBy: cleanUser,
          });
        }
      }

      if (recordsToSave.length === 0) {
        onNotify('Sin planes pendientes', 'Todos los meses con totales asignados ya están registrados.', 'info');
        return;
      }

      const ok = await onSaveMonthlyPlansBulk(recordsToSave);
      if (ok) {
        onNotify(
          'Planes registrados',
          `Se registraron ${recordsToSave.length} meses pendientes en ${selectedYear}.`,
          'success'
        );
      }
    } finally {
      setSavingBulk(false);
    }
  };

  const handleConfirmDeleteMonth = async () => {
    if (!deleteTarget || deleting || readOnly) return;
    setDeleting(true);
    try {
      const childIds = servicePlans
        .filter((sp) => sp.planMensualId === deleteTarget.id)
        .map((sp) => sp.id);
      const label = `${MONTHS_LIST.find((m) => m.month === deleteTarget.month)?.label} ${deleteTarget.year}`;
      const ok = await onDeletePlanMonth(deleteTarget.id, childIds, label);
      if (ok) {
        setDeleteTarget(null);
      }
    } finally {
      setDeleting(false);
    }
  };

  const editingServiceRecord = services.find((s) => s.id === editServicioId);

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A5F]">
            <CalendarRange className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Planes de energía eléctrica por meses y servicios
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Visualización general de planes mensuales y tablas de desglose detallado por servicio para el año {selectedYear}.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <span>Año:</span>
            <select
              aria-label="Seleccionar año"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={onGoToAutolecturas}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ClipboardList className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Autolecturas
          </button>
          <button
            type="button"
            onClick={onGoToBitacora}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            Bitácora
          </button>
        </div>
      </div>

      {/* Tabla resumen general por meses */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-xs font-semibold text-slate-900">
              Resumen anual de planes mensuales · {selectedYear}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Estado de registro y cuadre del plan asignado frente al desglose total de servicios.
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              disabled={savingBulk}
              onClick={() => void handleRegisterAllRemaining()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162B49] disabled:opacity-60"
            >
              {savingBulk && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Registrar meses pendientes
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="px-4 py-3">Mes</th>
                <th className="px-4 py-3 text-right">Plan Asignado (kWh)</th>
                <th className="px-4 py-3 text-right">Σ Desglose Servicios (kWh)</th>
                <th className="px-4 py-3 text-center">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {MONTHS_LIST.map((mInfo) => {
                const monthlyRecord =
                  monthlyPlans.find((p) => p.year === selectedYear && p.month === mInfo.month) ?? null;
                const itemsForMonth = servicePlans.filter(
                  (sp) => sp.year === selectedYear && sp.month === mInfo.month
                );
                const assigned = monthlyRecord
                  ? monthlyRecord.planMensualAsignado
                  : mInfo.defaultAssigned;
                const sumTotal = itemsForMonth.reduce((acc, curr) => acc + curr.planTotal, 0);
                const isRegistered = Boolean(monthlyRecord && assigned > 0);
                const isBalanced =
                  isRegistered && Math.abs(assigned - sumTotal) <= 0.01 && itemsForMonth.length > 0;
                const isSaving = savingMonthKey === `month-${mInfo.month}`;
                const isOpen = Boolean(expandedMonths[mInfo.month]);

                return (
                  <tr key={mInfo.month} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {mInfo.label}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatNumber(assigned)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatNumber(sumTotal)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {isRegistered ? (
                        isBalanced ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Registrado y Cuadrado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Registrado con Descuadre
                          </span>
                        )
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          Pendiente
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2 justify-end">
                        {/* Botón Ver Desglose con ícono de Ojo */}
                        <button
                          type="button"
                          title={isOpen ? 'Ocultar desglose' : 'Ver desglose'}
                          onClick={() => toggleMonthExpand(mInfo.month)}
                          className={`inline-flex items-center justify-center h-7 w-7 rounded-lg border transition-colors ${
                            isOpen
                              ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        {/* Botón Editar Plan Mensual Asignado con ícono de Lápiz */}
                        {!readOnly && (
                          <button
                            type="button"
                            title={`Editar plan asignado de ${mInfo.label}`}
                            onClick={() => handleOpenEditMonthTotal(mInfo.month, assigned)}
                            className="inline-flex items-center justify-center h-7 w-7 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                          </button>
                        )}

                        {/* Botón Registrar Plan Asignado con símbolo de + */}
                        {!isRegistered && !readOnly && (
                          <button
                            type="button"
                            title={`Registrar plan de ${mInfo.label}`}
                            disabled={isSaving}
                            onClick={() => void handleRegisterPresetMonth(mInfo.month)}
                            className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                          >
                            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tablas de desglose individual por mes (Enero a Diciembre ordenadas) */}
      <div className="space-y-6">
        <h3 className="font-display text-sm font-bold text-slate-900 border-b border-slate-200 pb-2">
          Desglose detallado por servicios para cada mes del año {selectedYear}
        </h3>

        {MONTHS_LIST.map((mInfo) => {
          const isExpanded = Boolean(expandedMonths[mInfo.month]);
          if (!isExpanded) return null;

          const monthlyRecord =
            monthlyPlans.find((p) => p.year === selectedYear && p.month === mInfo.month) ?? null;
          const assignedVal = monthlyRecord
            ? monthlyRecord.planMensualAsignado
            : mInfo.defaultAssigned;

          const existingServiceRows = servicePlans.filter(
            (sp) => sp.year === selectedYear && sp.month === mInfo.month
          );

          const serviceMap = new Map<string, ElectricidadPlanServicioRecord>();
          existingServiceRows.forEach((r) => serviceMap.set(r.servicioId, r));

          const presetData = PRESET_DESGLOSES_MENSUALES[mInfo.month];

          const rowsToDisplay = services.map((svc) => {
            const saved = serviceMap.get(svc.id);
            if (saved) {
              return {
                servicio: svc,
                hasSaved: true,
                planDia: saved.planDia,
                planPico: saved.planPico,
                planTotal: saved.planTotal,
                observaciones: saved.observaciones,
              };
            }
            if (presetData) {
              const matchPreset = presetData.items.find(
                (item) =>
                  item.servicioNombre.trim().toLowerCase() === svc.nombreServicio.trim().toLowerCase()
              );
              if (matchPreset) {
                return {
                  servicio: svc,
                  hasSaved: false,
                  planDia: matchPreset.planDia,
                  planPico: matchPreset.planPico,
                  planTotal: matchPreset.planTotal,
                  observaciones: '',
                };
              }
            }
            return {
              servicio: svc,
              hasSaved: false,
              planDia: 0,
              planPico: 0,
              planTotal: 0,
              observaciones: '',
            };
          });

          const rec = computeElectricidadPlanReconciliation(assignedVal, rowsToDisplay);
          const isRegistered = Boolean(monthlyRecord && assignedVal > 0);
          const isSaving = savingMonthKey === `month-${mInfo.month}`;
          const daysInMonthCount = getDaysInMonth(selectedYear, mInfo.month);

          return (
            <div key={mInfo.month} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              {/* Cabecera de la tabla del mes */}
              <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-display text-sm font-bold text-slate-900">
                      Desglose de {mInfo.label} {selectedYear}
                    </h4>
                    <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {daysInMonthCount} días
                    </span>
                    {isRegistered ? (
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-[#1E3A5F]">
                        Registrado en Firestore
                      </span>
                    ) : (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        No registrado (sugerencia predefinida)
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Plan mensual asignado: <strong className="font-mono">{formatNumber(assignedVal)} kWh</strong> | Suma total servicios: <strong className="font-mono">{formatNumber(rec.sumaPlanTotal)} kWh</strong>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!isRegistered && !readOnly && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleRegisterPresetMonth(mInfo.month)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162B49] disabled:opacity-60"
                    >
                      {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <Save className="h-3.5 w-3.5" />
                      Insertar / Registrar plan de {mInfo.label}
                    </button>
                  )}
                  {isRegistered && !readOnly && monthlyRecord && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(monthlyRecord)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Eliminar plan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleMonthExpand(mInfo.month)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Ocultar tabla
                  </button>
                </div>
              </div>

              {/* Tabla de servicios del mes */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                      <th className="px-3 py-2.5 text-center">#</th>
                      <th className="px-3 py-2.5">Servicio eléctrico</th>
                      <th className="px-3 py-2.5 text-right">Plan Día (kWh)</th>
                      <th className="px-3 py-2.5 text-right">Plan Pico (kWh)</th>
                      <th className="px-3 py-2.5 text-right">Plan Total (kWh)</th>
                      <th className="px-3 py-2.5">Observaciones</th>
                      <th className="px-3 py-2.5 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rowsToDisplay.map(({ servicio, hasSaved, planDia, planPico, planTotal, observaciones }, index) => (
                      <tr key={servicio.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 text-center font-mono text-[11px] text-slate-400">
                          {index + 1}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {servicio.nombreServicio}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                          {formatNumber(planDia)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                          {formatNumber(planPico)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-[#1E3A5F]">
                          {formatNumber(planTotal)}
                        </td>
                        <td className="px-3 py-2 text-slate-600 text-[11px]">
                          {observaciones || '—'}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenEditService(
                                  mInfo.month,
                                  servicio.id,
                                  planDia,
                                  planPico,
                                  observaciones
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium ${
                                hasSaved
                                  ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                  : 'bg-blue-50 text-[#1E3A5F] hover:bg-blue-100'
                              }`}
                            >
                              {hasSaved ? (
                                <>
                                  <Edit2 className="h-3 w-3" /> Editar
                                </>
                              ) : (
                                <>
                                  <PlusCircle className="h-3 w-3" /> Añadir
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-100 font-mono text-xs font-bold tabular-nums text-slate-900">
                      <td colSpan={2} className="px-3 py-2.5 font-sans">
                        TOTALES {mInfo.label.toUpperCase()} ({services.length} servicios)
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {formatNumber(rec.sumaPlanDia)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {formatNumber(rec.sumaPlanPico)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-[#1E3A5F]">
                        {formatNumber(rec.sumaPlanTotal)}
                      </td>
                      <td colSpan={2} className="px-3 py-2.5 font-sans text-[11px] font-medium text-slate-600 text-right">
                        Plan asignado: {formatNumber(assignedVal)} kWh
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal para Editar el Total Asignado del Mes */}
      <Modal
        open={editMonthModalOpen}
        title={`Modificar plan mensual asignado · ${MONTHS_LIST.find((m) => m.month === targetMonthForEdit)?.label} ${selectedYear}`}
        subtitle="Actualizar el total asignado por el organismo superior"
        onClose={() => !savingMonthTotal && setEditMonthModalOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingMonthTotal}
              onClick={() => setEditMonthModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingMonthTotal}
              onClick={() => void handleSaveMonthTotal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49] disabled:opacity-60"
            >
              {savingMonthTotal && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Guardar nuevo total
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs text-slate-700">
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">Nuevo Plan Mensual Asignado (kWh)</span>
            <input
              type="number"
              min="0"
              step="any"
              value={targetMonthAssignedInput}
              onChange={(e) => setTargetMonthAssignedInput(e.target.value)}
              placeholder="Ej. 175000"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:outline-none focus:border-[#1E3A5F]"
            />
          </label>
          <p className="text-[11px] text-slate-500">
            Modificar este valor te permite reajustar el plan mensual ante cualquier cambio o actualización enviada por el organismo superior antes o durante el mes.
          </p>
        </div>
      </Modal>

      {/* Modal para Añadir / Editar Plan de un Servicio */}
      <Modal
        open={editModalOpen}
        title={`Asignar plan a servicio · ${MONTHS_LIST.find((m) => m.month === editMonth)?.label} ${selectedYear}`}
        subtitle={editingServiceRecord ? editingServiceRecord.nombreServicio : undefined}
        onClose={() => !savingService && setEditModalOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingService}
              onClick={() => setEditModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingService}
              onClick={() => void handleSaveSingleServiceAllocation()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49] disabled:opacity-60"
            >
              {savingService && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Guardar asignación
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs text-slate-700">
          <div>
            <p className="font-semibold text-slate-900">{editingServiceRecord?.nombreServicio}</p>
            <p className="text-[11px] text-slate-500">
              Municipio: {editingServiceRecord?.municipio} | Folio: {editingServiceRecord?.folio} | Tarifa: {editingServiceRecord?.tarifa}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">Plan Día (kWh)</span>
              <input
                type="number"
                min="0"
                step="any"
                value={editPlanDia}
                onChange={(e) => setEditPlanDia(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:outline-none focus:border-[#1E3A5F]"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">Plan Pico (kWh)</span>
              <input
                type="number"
                min="0"
                step="any"
                value={editPlanPico}
                onChange={(e) => setEditPlanPico(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:outline-none focus:border-[#1E3A5F]"
              />
            </label>
          </div>

          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">Plan Total calculado</p>
            <p className="font-mono text-sm font-bold text-[#1E3A5F] mt-0.5">
              {formatNumber(round2((Number(editPlanDia.replace(/,/g, '')) || 0) + (Number(editPlanPico.replace(/,/g, '')) || 0)))} kWh
            </p>
          </div>

          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">Observaciones del servicio</span>
            <input
              type="text"
              maxLength={500}
              value={editObservaciones}
              onChange={(e) => setEditObservaciones(e.target.value)}
              placeholder="Notas opcionales..."
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </label>
        </div>
      </Modal>

      {/* Modal de confirmación para eliminar plan mensual */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Eliminar plan mensual de electricidad"
        subtitle={
          deleteTarget
            ? `${MONTHS_LIST.find((m) => m.month === deleteTarget.month)?.label} ${deleteTarget.year}`
            : undefined
        }
        onClose={() => !deleting && setDeleteTarget(null)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDeleteMonth()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Eliminar plan mensual
            </button>
          </div>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600">
          Esta acción eliminará el plan mensual asignado y todo su desglose por servicio para este mes en Firebase Firestore. Las autolecturas no se verán afectadas, pero las columnas de Plan en Bitácora volverán a mostrarse pendientes para este período.
        </p>
      </Modal>
    </div>
  );
}
