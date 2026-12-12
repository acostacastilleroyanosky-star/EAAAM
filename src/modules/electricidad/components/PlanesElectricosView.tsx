import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileSpreadsheet,
  Loader2,
  Save,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  PRESET_DESGLOSES_MENSUALES,
  PRESET_PLANES_MENSUALES_ENE_OCT,
  findMatchingServiceForPreset,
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

interface ServiceDraftAllocation {
  planDia: string;
  planPico: string;
  observaciones: string;
}

const MONTHS_ES = [
  { value: 1, label: 'Enero' },
  { value: 2, label: 'Febrero' },
  { value: 3, label: 'Marzo' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Mayo' },
  { value: 6, label: 'Junio' },
  { value: 7, label: 'Julio' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Septiembre' },
  { value: 10, label: 'Octubre' },
  { value: 11, label: 'Noviembre' },
  { value: 12, label: 'Diciembre' },
];

function getMonthLabel(month: number): string {
  return MONTHS_ES.find((m) => m.value === month)?.label ?? String(month);
}

function buildPeriodKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function buildDraftFromSaved(params: {
  year: number;
  month: number;
  services: ServicioElectricoRecord[];
  monthlyPlans: ElectricidadPlanMensualRecord[];
  servicePlans: ElectricidadPlanServicioRecord[];
}): {
  planMensualAsignado: string;
  organismo: string;
  observaciones: string;
  byService: Record<string, ServiceDraftAllocation>;
} {
  const { year, month, services, monthlyPlans, servicePlans } = params;
  const existingMonthly =
    monthlyPlans.find((p) => p.year === year && p.month === month) ?? null;

  const existingByServiceId = new Map<string, ElectricidadPlanServicioRecord>();
  servicePlans
    .filter((sp) => sp.year === year && sp.month === month)
    .forEach((sp) => existingByServiceId.set(sp.servicioId, sp));

  const byService: Record<string, ServiceDraftAllocation> = {};
  for (const s of services) {
    const saved = existingByServiceId.get(s.id);
    byService[s.id] = {
      planDia: saved ? String(saved.planDia) : '',
      planPico: saved ? String(saved.planPico) : '',
      observaciones: saved?.observaciones ?? '',
    };
  }

  return {
    planMensualAsignado: existingMonthly ? String(existingMonthly.planMensualAsignado) : '',
    organismo: existingMonthly?.organismo || 'Organismo Superior',
    observaciones: existingMonthly?.observaciones ?? '',
    byService,
  };
}

function parseNonNegativeInput(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  return round2(num);
}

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
  const currentMonth = new Date().getMonth() + 1;

  const [selectedYear, setSelectedYear] = useState<number>(() => currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(() => currentMonth);

  const [planMensualAsignadoInput, setPlanMensualAsignadoInput] = useState<string>('');
  const [organismo, setOrganismo] = useState<string>('Organismo Superior');
  const [observaciones, setObservaciones] = useState<string>('');
  const [draftByService, setDraftByService] = useState<Record<string, ServiceDraftAllocation>>({});
  const [dirty, setDirty] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [savingBulkPreset, setSavingBulkPreset] = useState<boolean>(false);
  const [savingBreakdownsPreset, setSavingBreakdownsPreset] = useState<boolean>(false);
  const [serviceSearch, setServiceSearch] = useState<string>('');
  const [copySourcePeriod, setCopySourcePeriod] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<ElectricidadPlanMensualRecord | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const yearOptions = useMemo(() => {
    const years = new Set<number>();
    for (let y = currentYear - 2; y <= currentYear + 3; y++) {
      years.add(y);
    }
    monthlyPlans.forEach((p) => years.add(p.year));
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, monthlyPlans]);

  const existingMonthlyPlan = useMemo(
    () => monthlyPlans.find((p) => p.year === selectedYear && p.month === selectedMonth) ?? null,
    [monthlyPlans, selectedYear, selectedMonth]
  );

  // Sincroniza el borrador desde Firestore cuando cambia el período o llegan datos remotos (si no hay cambios sin guardar)
  useEffect(() => {
    if (dirty) return;
    const loaded = buildDraftFromSaved({
      year: selectedYear,
      month: selectedMonth,
      services,
      monthlyPlans,
      servicePlans,
    });
    setPlanMensualAsignadoInput(loaded.planMensualAsignado);
    setOrganismo(loaded.organismo);
    setObservaciones(loaded.observaciones);
    setDraftByService(loaded.byService);
  }, [selectedYear, selectedMonth, services, monthlyPlans, servicePlans, dirty]);

  const selectPeriod = (year: number, month: number) => {
    setDirty(false);
    setSelectedYear(year);
    setSelectedMonth(month);
    const loaded = buildDraftFromSaved({
      year,
      month,
      services,
      monthlyPlans,
      servicePlans,
    });
    setPlanMensualAsignadoInput(loaded.planMensualAsignado);
    setOrganismo(loaded.organismo);
    setObservaciones(loaded.observaciones);
    setDraftByService(loaded.byService);
  };

  const parsedAllocations = useMemo(() => {
    return services.map((s) => {
      const entry = draftByService[s.id] ?? { planDia: '', planPico: '', observaciones: '' };
      const planDia = parseNonNegativeInput(entry.planDia);
      const planPico = parseNonNegativeInput(entry.planPico);
      const planTotal = round2(planDia + planPico);
      return {
        service: s,
        planDia,
        planPico,
        planTotal,
        observaciones: entry.observaciones,
      };
    });
  }, [services, draftByService]);

  const parsedPlanMensualAsignado = useMemo(
    () => parseNonNegativeInput(planMensualAsignadoInput),
    [planMensualAsignadoInput]
  );

  const reconciliation = useMemo(
    () => computeElectricidadPlanReconciliation(parsedPlanMensualAsignado, parsedAllocations),
    [parsedPlanMensualAsignado, parsedAllocations]
  );

  const filteredAllocations = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return parsedAllocations;
    return parsedAllocations.filter(
      ({ service }) =>
        service.nombreServicio.toLowerCase().includes(q) ||
        service.municipio.toLowerCase().includes(q) ||
        service.folio.toLowerCase().includes(q) ||
        service.ruta.toLowerCase().includes(q) ||
        service.tarifa.toLowerCase().includes(q)
    );
  }, [parsedAllocations, serviceSearch]);

  const copyablePlans = useMemo(
    () =>
      monthlyPlans.filter(
        (p) => !(p.year === selectedYear && p.month === selectedMonth)
      ),
    [monthlyPlans, selectedYear, selectedMonth]
  );

  const effectiveCopyPeriod = copyablePlans.some(
    (p) => buildPeriodKey(p.year, p.month) === copySourcePeriod
  )
    ? copySourcePeriod
    : copyablePlans[0]
      ? buildPeriodKey(copyablePlans[0].year, copyablePlans[0].month)
      : '';

  const handleCopyFromPeriod = () => {
    if (readOnly || !effectiveCopyPeriod) return;
    const [yStr, mStr] = effectiveCopyPeriod.split('-');
    const srcYear = Number(yStr);
    const srcMonth = Number(mStr);
    const loaded = buildDraftFromSaved({
      year: srcYear,
      month: srcMonth,
      services,
      monthlyPlans,
      servicePlans,
    });
    setPlanMensualAsignadoInput(loaded.planMensualAsignado);
    setOrganismo(loaded.organismo);
    setObservaciones(loaded.observaciones);
    setDraftByService(loaded.byService);
    setDirty(true);
    onNotify(
      'Desglose copiado',
      `Se copiaron las asignaciones de ${getMonthLabel(srcMonth)} ${srcYear} al borrador de ${getMonthLabel(selectedMonth)} ${selectedYear}.`,
      'info'
    );
  };

  const handleUpdateServiceField = (
    servicioId: string,
    field: keyof ServiceDraftAllocation,
    value: string
  ) => {
    setDirty(true);
    setDraftByService((prev) => {
      const current = prev[servicioId] ?? { planDia: '', planPico: '', observaciones: '' };
      return {
        ...prev,
        [servicioId]: {
          ...current,
          [field]: value,
        },
      };
    });
  };

  const handleSave = async () => {
    if (readOnly || saving) return;
    if (services.length === 0) {
      onNotify(
        'Catálogo de servicios vacío',
        'Registra primero los servicios eléctricos en Generales para poder desglosar el plan mensual.',
        'warning'
      );
      return;
    }

    const rawInputTrim = planMensualAsignadoInput.replace(/,/g, '').trim();
    const rawNum = rawInputTrim === '' ? 0 : Number(rawInputTrim);
    if (!Number.isFinite(rawNum) || rawNum < 0) {
      onNotify(
        'Plan mensual inválido',
        'El plan mensual asignado debe ser un valor numérico mayor o igual a 0.',
        'error'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const monthPadded = String(selectedMonth).padStart(2, '0');
    const planMensualId = existingMonthlyPlan?.id || `eplan-${selectedYear}-${monthPadded}`;
    const cleanUser = currentUserLabel.trim() || 'Usuario EAAAM';

    const monthlyPlan: ElectricidadPlanMensualRecord = {
      id: planMensualId,
      year: selectedYear,
      month: selectedMonth,
      planMensualAsignado: round2(rawNum),
      organismo: organismo.trim() || 'Organismo Superior',
      observaciones: observaciones.trim(),
      createdAt: existingMonthlyPlan?.createdAt || nowIso,
      createdBy: existingMonthlyPlan?.createdBy || cleanUser,
      updatedAt: nowIso,
      updatedBy: cleanUser,
    };

    const serviceAllocations: ElectricidadPlanServicioRecord[] = parsedAllocations.map((item) => ({
      id: `eplansvc-${selectedYear}-${monthPadded}-${item.service.id}`,
      planMensualId,
      servicioId: item.service.id,
      year: selectedYear,
      month: selectedMonth,
      planDia: item.planDia,
      planPico: item.planPico,
      planTotal: item.planTotal,
      observaciones: item.observaciones.trim(),
      updatedAt: nowIso,
      updatedBy: cleanUser,
    }));

    setSaving(true);
    try {
      const ok = await onSavePlanMonth({ monthlyPlan, serviceAllocations });
      if (!ok) return;
      setDirty(false);
      const periodName = `${getMonthLabel(selectedMonth)} ${selectedYear}`;
      if (!reconciliation.isBalanced) {
        onNotify(
          `Plan de ${periodName} guardado con descuadre`,
          `Atención: la suma de los ${services.length} servicios (${formatNumber(reconciliation.sumaPlanTotal)} kWh) no coincide con el plan mensual asignado (${formatNumber(reconciliation.planMensualAsignado)} kWh). Diferencia: ${formatNumber(reconciliation.diferencia)} kWh.`,
          'warning'
        );
      } else {
        onNotify(
          `Plan de ${periodName} guardado`,
          `Cuadre exacto de ${formatNumber(reconciliation.planMensualAsignado)} kWh registrado para ${services.length} servicios y conectado a Bitácora.`,
          'success'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteMonth = async () => {
    if (!deleteTarget || deleting || readOnly) return;
    setDeleting(true);
    try {
      const childIds = servicePlans
        .filter((sp) => sp.planMensualId === deleteTarget.id)
        .map((sp) => sp.id);
      const label = `${getMonthLabel(deleteTarget.month)} ${deleteTarget.year}`;
      const ok = await onDeletePlanMonth(deleteTarget.id, childIds, label);
      if (ok) {
        setDeleteTarget(null);
        if (deleteTarget.year === selectedYear && deleteTarget.month === selectedMonth) {
          setDirty(false);
        }
      }
    } finally {
      setDeleting(false);
    }
  };

  const preparedBreakdownMonths = useMemo(
    () =>
      Object.values(PRESET_DESGLOSES_MENSUALES).sort((a, b) => a.month - b.month),
    []
  );

  const activeMonthPresetBreakdown = PRESET_DESGLOSES_MENSUALES[selectedMonth] ?? null;

  const needsPresetForSelectedYear = useMemo(
    () =>
      PRESET_PLANES_MENSUALES_ENE_OCT.some((item) => {
        const existing = monthlyPlans.find(
          (p) => p.year === selectedYear && p.month === item.month
        );
        return (
          !existing ||
          Math.abs(existing.planMensualAsignado - item.planMensualAsignado) > 0.01
        );
      }),
    [monthlyPlans, selectedYear]
  );

  const needsBreakdownPresetForSelectedYear = useMemo(() => {
    if (services.length === 0) return false;
    return preparedBreakdownMonths.some((preset) => {
      const existingMonthly = monthlyPlans.find(
        (p) => p.year === selectedYear && p.month === preset.month
      );
      if (
        !existingMonthly ||
        Math.abs(existingMonthly.planMensualAsignado - preset.planMensualAsignado) > 0.01
      ) {
        return true;
      }
      return preset.items.some((item) => {
        const matched = findMatchingServiceForPreset(item.servicioNombre, services);
        if (!matched) return false;
        const saved = servicePlans.find(
          (sp) =>
            sp.year === selectedYear &&
            sp.month === preset.month &&
            sp.servicioId === matched.id
        );
        return (
          !saved ||
          Math.abs(saved.planDia - item.planDia) > 0.01 ||
          Math.abs(saved.planPico - item.planPico) > 0.01
        );
      });
    });
  }, [monthlyPlans, preparedBreakdownMonths, selectedYear, servicePlans, services]);

  const handleLoadMonthPresetIntoDraft = () => {
    if (readOnly || !activeMonthPresetBreakdown) return;
    if (services.length === 0) {
      onNotify(
        'Catálogo de servicios vacío',
        'Registra primero los servicios eléctricos en Generales para asignar los desgloses.',
        'warning'
      );
      return;
    }

    const nextByService: Record<string, ServiceDraftAllocation> = {};
    for (const s of services) {
      nextByService[s.id] = {
        planDia: '0',
        planPico: '0',
        observaciones: draftByService[s.id]?.observaciones ?? '',
      };
    }

    let matchedCount = 0;
    const unmatchedNames: string[] = [];

    for (const item of activeMonthPresetBreakdown.items) {
      const matched = findMatchingServiceForPreset(item.servicioNombre, services);
      if (!matched) {
        unmatchedNames.push(item.servicioNombre);
        continue;
      }
      matchedCount++;
      nextByService[matched.id] = {
        planDia: String(item.planDia),
        planPico: String(item.planPico),
        observaciones: draftByService[matched.id]?.observaciones ?? '',
      };
    }

    setPlanMensualAsignadoInput(String(activeMonthPresetBreakdown.planMensualAsignado));
    setDraftByService(nextByService);
    setDirty(true);

    if (unmatchedNames.length > 0) {
      onNotify(
        `Desglose de ${activeMonthPresetBreakdown.monthLabel} cargado con observaciones`,
        `Se asignaron ${matchedCount} de ${activeMonthPresetBreakdown.items.length} servicios. No encontrados en catálogo: ${unmatchedNames.join(', ')}.`,
        'warning'
      );
    } else {
      onNotify(
        `Desglose de ${activeMonthPresetBreakdown.monthLabel} cargado`,
        `Se cargaron los ${matchedCount} servicios (${formatNumber(activeMonthPresetBreakdown.planMensualAsignado)} kWh). Revisa y pulsa Guardar plan para persistir en Firestore.`,
        'info'
      );
    }
  };

  const handleApplyPresetEneOct = async () => {
    if (readOnly || savingBulkPreset) return;
    setSavingBulkPreset(true);
    try {
      const nowIso = new Date().toISOString();
      const cleanUser = currentUserLabel.trim() || 'Usuario EAAAM';
      const records: ElectricidadPlanMensualRecord[] = PRESET_PLANES_MENSUALES_ENE_OCT.map((item) => {
        const monthPadded = String(item.month).padStart(2, '0');
        const existing =
          monthlyPlans.find((p) => p.year === selectedYear && p.month === item.month) ?? null;
        return {
          id: existing?.id || `eplan-${selectedYear}-${monthPadded}`,
          year: selectedYear,
          month: item.month,
          planMensualAsignado: item.planMensualAsignado,
          organismo: existing?.organismo || 'Organismo Superior',
          observaciones: existing?.observaciones || '',
          createdAt: existing?.createdAt || nowIso,
          createdBy: existing?.createdBy || cleanUser,
          updatedAt: nowIso,
          updatedBy: cleanUser,
        };
      });

      const ok = await onSaveMonthlyPlansBulk(records);
      if (!ok) return;

      setDirty(false);
      setSelectedMonth(1);
      setPlanMensualAsignadoInput(String(PRESET_PLANES_MENSUALES_ENE_OCT[0].planMensualAsignado));
      onNotify(
        `Planes de ${selectedYear} registrados`,
        `Se guardaron en Firestore los planes mensuales asignados de Enero a Octubre ${selectedYear} (10 meses). Selecciona cada mes para completar el desglose por servicio.`,
        'success'
      );
    } finally {
      setSavingBulkPreset(false);
    }
  };

  const handleApplyPreparedBreakdownsBulk = async () => {
    if (readOnly || savingBreakdownsPreset || services.length === 0) return;
    setSavingBreakdownsPreset(true);
    try {
      const nowIso = new Date().toISOString();
      const cleanUser = currentUserLabel.trim() || 'Usuario EAAAM';
      let savedMonthsCount = 0;
      const allUnmatched = new Set<string>();

      for (const preset of preparedBreakdownMonths) {
        const monthPadded = String(preset.month).padStart(2, '0');
        const existingMonthly =
          monthlyPlans.find((p) => p.year === selectedYear && p.month === preset.month) ?? null;
        const planMensualId = existingMonthly?.id || `eplan-${selectedYear}-${monthPadded}`;

        const monthlyPlan: ElectricidadPlanMensualRecord = {
          id: planMensualId,
          year: selectedYear,
          month: preset.month,
          planMensualAsignado: preset.planMensualAsignado,
          organismo: existingMonthly?.organismo || 'Organismo Superior',
          observaciones: existingMonthly?.observaciones || '',
          createdAt: existingMonthly?.createdAt || nowIso,
          createdBy: existingMonthly?.createdBy || cleanUser,
          updatedAt: nowIso,
          updatedBy: cleanUser,
        };

        const presetByServiceId = new Map<string, { planDia: number; planPico: number }>();
        for (const item of preset.items) {
          const matched = findMatchingServiceForPreset(item.servicioNombre, services);
          if (!matched) {
            allUnmatched.add(item.servicioNombre);
            continue;
          }
          presetByServiceId.set(matched.id, {
            planDia: item.planDia,
            planPico: item.planPico,
          });
        }

        const serviceAllocations: ElectricidadPlanServicioRecord[] = services.map((svc) => {
          const alloc = presetByServiceId.get(svc.id) ?? { planDia: 0, planPico: 0 };
          const prevSvc = servicePlans.find(
            (sp) => sp.planMensualId === planMensualId && sp.servicioId === svc.id
          );
          return {
            id: `eplansvc-${selectedYear}-${monthPadded}-${svc.id}`,
            planMensualId,
            servicioId: svc.id,
            year: selectedYear,
            month: preset.month,
            planDia: alloc.planDia,
            planPico: alloc.planPico,
            planTotal: round2(alloc.planDia + alloc.planPico),
            observaciones: prevSvc?.observaciones ?? '',
            updatedAt: nowIso,
            updatedBy: cleanUser,
          };
        });

        const ok = await onSavePlanMonth({ monthlyPlan, serviceAllocations });
        if (!ok) return;
        savedMonthsCount++;
      }

      setDirty(false);
      const monthNames = preparedBreakdownMonths.map((m) => m.monthLabel).join(', ');
      if (allUnmatched.size > 0) {
        onNotify(
          `Desgloses registrados con avisos (${savedMonthsCount} meses)`,
          `Se guardaron ${monthNames} ${selectedYear}, pero estos nombres no coincidieron en Generales: ${Array.from(allUnmatched).join(', ')}.`,
          'warning'
        );
      } else {
        onNotify(
          `Desgloses registrados en ${selectedYear}`,
          `Se guardaron los planes y desgloses completos por servicio para: ${monthNames} ${selectedYear}.`,
          'success'
        );
      }
    } finally {
      setSavingBreakdownsPreset(false);
    }
  };

  const historyRows = useMemo(() => {
    return [...monthlyPlans]
      .sort((a, b) => b.year - a.year || b.month - a.month)
      .map((plan) => {
        const items = servicePlans.filter((sp) => sp.planMensualId === plan.id);
        const rec = computeElectricidadPlanReconciliation(
          plan.planMensualAsignado,
          items
        );
        return {
          plan,
          reconciliation: rec,
          serviceCount: items.length,
        };
      });
  }, [monthlyPlans, servicePlans]);

  const showMismatchAlert =
    (reconciliation.planMensualAsignado > 0 || reconciliation.sumaPlanTotal > 0) &&
    !reconciliation.isBalanced;
  const showBalancedBanner =
    reconciliation.planMensualAsignado > 0 && reconciliation.isBalanced;
  const daysInSelectedMonth = getDaysInMonth(selectedYear, selectedMonth);

  return (
    <div className="space-y-4">
      {/* Encabezado del submenú Planes */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A5F]">
            <CalendarRange className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Planes mensuales de energía eléctrica
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Registra el plan mensual asignado por el organismo superior y desglósalo por servicio en{' '}
              <strong>Plan Día</strong> y <strong>Plan Pico</strong> para obtener el{' '}
              <strong>Plan Total</strong> y alimentar automáticamente la Bitácora.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onGoToAutolecturas}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ClipboardList className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Ir a Autolecturas
          </button>
          <button
            type="button"
            onClick={onGoToBitacora}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            Abrir Bitácora
          </button>
        </div>
      </div>

      {/* Carga rápida de los planes mensuales y desgloses preparados */}
      {!readOnly && (needsPresetForSelectedYear || needsBreakdownPresetForSelectedYear) && (
        <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <p className="font-display text-xs font-semibold text-[#162B49]">
              Planilla de planes lista para registrar en {selectedYear}
            </p>
            <p className="font-mono text-[11px] leading-relaxed text-slate-700">
              Totales Ene–Oct: 225,000 · 176,581 · 172,500 · 172,500 · 140,000 · 144,677 · 140,000 ·
              161,000 · 120,000 · 120,000 kWh
            </p>
            <p className="text-[11px] text-[#1E3A5F]">
              Desgloses por servicio preparados ({preparedBreakdownMonths.length}/10 meses):{' '}
              <strong>{preparedBreakdownMonths.map((m) => m.monthLabel).join(', ')}</strong>.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {needsPresetForSelectedYear && (
              <button
                type="button"
                disabled={savingBulkPreset || savingBreakdownsPreset}
                onClick={() => void handleApplyPresetEneOct()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-white px-3.5 py-2 text-xs font-medium text-[#1E3A5F] hover:bg-blue-50 disabled:opacity-60"
              >
                {savingBulkPreset ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {savingBulkPreset
                  ? `Registrando totales...`
                  : `Registrar totales Ene–Oct ${selectedYear}`}
              </button>
            )}
            {needsBreakdownPresetForSelectedYear && (
              <button
                type="button"
                disabled={savingBreakdownsPreset || savingBulkPreset || services.length === 0}
                onClick={() => void handleApplyPreparedBreakdownsBulk()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49] disabled:opacity-60"
              >
                {savingBreakdownsPreset ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {savingBreakdownsPreset
                  ? `Guardando desgloses...`
                  : `Registrar desgloses (${preparedBreakdownMonths.map((m) => m.monthLabel).join(', ')})`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Configuración del período y plan mensual asignado */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Asignación mensual · {getMonthLabel(selectedMonth)} {selectedYear}
              </h3>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                {daysInSelectedMonth} días en el mes
              </span>
              {existingMonthlyPlan ? (
                <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-[#1E3A5F]">
                  Registrado en Firestore
                </span>
              ) : (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  Nuevo período
                </span>
              )}
              {dirty && (
                <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                  Cambios sin guardar
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              En Bitácora, el Plan Pico y el Plan Total mensual de cada servicio se prorratean entre{' '}
              {daysInSelectedMonth} días para calcular las columnas diarias y acumuladas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!readOnly && activeMonthPresetBreakdown && (
              <button
                type="button"
                disabled={services.length === 0}
                onClick={handleLoadMonthPresetIntoDraft}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-medium text-[#1E3A5F] hover:bg-blue-100 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                Cargar desglose {activeMonthPresetBreakdown.monthLabel} (17 serv.)
              </button>
            )}

            {!readOnly && copyablePlans.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                <select
                  aria-label="Mes origen para copiar plan"
                  value={effectiveCopyPeriod}
                  onChange={(e) => setCopySourcePeriod(e.target.value)}
                  className="bg-transparent text-xs text-slate-700 focus:outline-none"
                >
                  {copyablePlans.map((p) => (
                    <option key={p.id} value={buildPeriodKey(p.year, p.month)}>
                      {getMonthLabel(p.month)} {p.year} ({formatNumber(p.planMensualAsignado)} kWh)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleCopyFromPeriod}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Copy className="h-3 w-3 text-slate-500" aria-hidden="true" />
                  Copiar
                </button>
              </div>
            )}

            {!readOnly && (
              <button
                type="button"
                disabled={saving || services.length === 0}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {saving
                  ? 'Guardando plan...'
                  : `Guardar plan de ${getMonthLabel(selectedMonth)} ${selectedYear}`}
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <label className="block lg:col-span-2">
            <span className="text-[11px] font-medium text-slate-600">Año</span>
            <select
              aria-label="Año del plan eléctrico"
              value={selectedYear}
              onChange={(e) => selectPeriod(Number(e.target.value), selectedMonth)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>

          <label className="block lg:col-span-2">
            <span className="text-[11px] font-medium text-slate-600">Mes</span>
            <select
              aria-label="Mes del plan eléctrico"
              value={selectedMonth}
              onChange={(e) => selectPeriod(selectedYear, Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              {MONTHS_ES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block lg:col-span-3">
            <span className="text-[11px] font-medium text-slate-600">
              Plan mensual asignado (kWh)
            </span>
            <input
              type="number"
              min="0"
              step="any"
              disabled={readOnly}
              placeholder="Ej. 225000"
              value={planMensualAsignadoInput}
              onChange={(e) => {
                setDirty(true);
                setPlanMensualAsignadoInput(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-semibold tabular-nums text-slate-900 disabled:bg-slate-50"
            />
          </label>

          <label className="block lg:col-span-2">
            <span className="text-[11px] font-medium text-slate-600">Organismo asignador</span>
            <input
              type="text"
              maxLength={150}
              disabled={readOnly}
              placeholder="Organismo Superior"
              value={organismo}
              onChange={(e) => {
                setDirty(true);
                setOrganismo(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 disabled:bg-slate-50"
            />
          </label>

          <label className="block sm:col-span-2 lg:col-span-3">
            <span className="text-[11px] font-medium text-slate-600">Observaciones del mes</span>
            <input
              type="text"
              maxLength={500}
              disabled={readOnly}
              placeholder="Notas sobre la asignación mensual..."
              value={observaciones}
              onChange={(e) => {
                setDirty(true);
                setObservaciones(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 disabled:bg-slate-50"
            />
          </label>
        </div>

        {/* Resumen de cuadre */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] text-slate-500">Plan mensual asignado</p>
            <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
              {formatNumber(reconciliation.planMensualAsignado)} kWh
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] text-slate-500">Σ Plan Día ({services.length} serv.)</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-800">
              {formatNumber(reconciliation.sumaPlanDia)} kWh
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] text-slate-500">Σ Plan Pico ({services.length} serv.)</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-800">
              {formatNumber(reconciliation.sumaPlanPico)} kWh
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] text-slate-500">Σ Plan Total servicios</p>
            <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#1E3A5F]">
              {formatNumber(reconciliation.sumaPlanTotal)} kWh
            </p>
          </div>

          <div
            className={`col-span-2 rounded-lg border p-3 sm:col-span-1 ${
              showMismatchAlert
                ? 'border-red-300 bg-red-50'
                : showBalancedBanner
                  ? 'border-emerald-300 bg-emerald-50'
                  : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <p className="text-[11px] text-slate-600">Diferencia (Asignado − Total)</p>
            <p
              className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                showMismatchAlert
                  ? 'text-red-700'
                  : showBalancedBanner
                    ? 'text-emerald-700'
                    : 'text-slate-700'
              }`}
            >
              {reconciliation.diferencia > 0 ? '+' : ''}
              {formatNumber(reconciliation.diferencia)} kWh
            </p>
          </div>
        </div>

        {/* Alerta explícita de descuadre o confirmación de cuadre exacto */}
        {showMismatchAlert && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <div>
              <p className="font-semibold text-red-950">
                Alerta de descuadre: los planes por servicio no totalizan el plan mensual asignado
              </p>
              <p className="mt-0.5 leading-relaxed">
                {reconciliation.diferencia > 0 ? (
                  <>
                    El total desglosado entre los {services.length} servicios es{' '}
                    <strong className="font-mono">{formatNumber(reconciliation.sumaPlanTotal)} kWh</strong>,
                    pero el plan mensual asignado es{' '}
                    <strong className="font-mono">
                      {formatNumber(reconciliation.planMensualAsignado)} kWh
                    </strong>
                    . Faltan{' '}
                    <strong className="font-mono">{formatNumber(reconciliation.diferencia)} kWh</strong>{' '}
                    por asignar.
                  </>
                ) : (
                  <>
                    El total desglosado entre los {services.length} servicios es{' '}
                    <strong className="font-mono">{formatNumber(reconciliation.sumaPlanTotal)} kWh</strong>{' '}
                    y excede el plan mensual asignado (
                    <strong className="font-mono">
                      {formatNumber(reconciliation.planMensualAsignado)} kWh
                    </strong>
                    ) por{' '}
                    <strong className="font-mono">
                      {formatNumber(Math.abs(reconciliation.diferencia))} kWh
                    </strong>
                    .
                  </>
                )}
              </p>
            </div>
          </div>
        )}

        {showBalancedBanner && (
          <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>
              Cuadre exacto verificado: los {services.length} servicios totalizan exactamente{' '}
              <strong className="font-mono">
                {formatNumber(reconciliation.planMensualAsignado)} kWh
              </strong>{' '}
              para {getMonthLabel(selectedMonth)} {selectedYear}.
            </span>
          </div>
        )}
      </div>

      {/* Tabla de desglose por servicio */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-xs font-semibold text-slate-900">
              Desglose por servicio eléctrico ({services.length} servicios del padrón ·{' '}
              {reconciliation.serviciosConPlan} con plan asignado)
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Plan Total por servicio = Plan Día + Plan Pico.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Filtrar servicio eléctrico en planes"
              placeholder="Filtrar por servicio, municipio o folio..."
              value={serviceSearch}
              onChange={(e) => setServiceSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-400"
            />
          </div>
        </div>

        {services.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-xs text-slate-500">
              No existen servicios eléctricos registrados en Generales todavía.
            </p>
            <button
              type="button"
              onClick={onGoToMasterCatalog}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              Ir a Servicios Eléctricos
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="px-3 py-3 text-center">#</th>
                  <th className="px-3 py-3">Servicio eléctrico</th>
                  <th className="px-3 py-3">Municipio</th>
                  <th className="px-3 py-3">Folio</th>
                  <th className="px-3 py-3">Tarifa</th>
                  <th className="px-3 py-3 text-right">Plan Día (kWh)</th>
                  <th className="px-3 py-3 text-right">Plan Pico (kWh)</th>
                  <th className="px-3 py-3 text-right">Plan Total (kWh)</th>
                  <th className="px-3 py-3">Observaciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAllocations.map(({ service, planTotal }, index) => {
                  const draft = draftByService[service.id] ?? {
                    planDia: '',
                    planPico: '',
                    observaciones: '',
                  };
                  const originalIndex =
                    services.findIndex((s) => s.id === service.id) + 1 || index + 1;

                  return (
                    <tr key={service.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 text-center font-mono text-[11px] text-slate-400">
                        {originalIndex}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {service.nombreServicio}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{service.municipio}</td>
                      <td className="px-3 py-2 font-mono text-slate-700">{service.folio}</td>
                      <td className="px-3 py-2 font-mono text-slate-700">{service.tarifa}</td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          disabled={readOnly}
                          aria-label={`Plan Día para ${service.nombreServicio}`}
                          placeholder="0.00"
                          value={draft.planDia}
                          onChange={(e) =>
                            handleUpdateServiceField(service.id, 'planDia', e.target.value)
                          }
                          className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-[#1E3A5F] focus:outline-none disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          disabled={readOnly}
                          aria-label={`Plan Pico para ${service.nombreServicio}`}
                          placeholder="0.00"
                          value={draft.planPico}
                          onChange={(e) =>
                            handleUpdateServiceField(service.id, 'planPico', e.target.value)
                          }
                          className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-[#1E3A5F] focus:outline-none disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-[#1E3A5F]">
                        {formatNumber(planTotal)}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          maxLength={500}
                          disabled={readOnly}
                          aria-label={`Observaciones para ${service.nombreServicio}`}
                          placeholder="Opcional..."
                          value={draft.observaciones}
                          onChange={(e) =>
                            handleUpdateServiceField(service.id, 'observaciones', e.target.value)
                          }
                          className="w-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 placeholder:text-slate-300 focus:border-[#1E3A5F] focus:outline-none disabled:bg-slate-50"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-100 font-mono text-xs font-bold tabular-nums text-slate-900">
                  <td colSpan={5} className="px-3 py-3 font-sans">
                    TOTAL DESGLOSE ({services.length} servicios)
                  </td>
                  <td className="px-3 py-3 text-right">
                    {formatNumber(reconciliation.sumaPlanDia)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {formatNumber(reconciliation.sumaPlanPico)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right ${
                      showMismatchAlert
                        ? 'text-red-700'
                        : showBalancedBanner
                          ? 'text-emerald-700'
                          : 'text-[#1E3A5F]'
                    }`}
                  >
                    {formatNumber(reconciliation.sumaPlanTotal)}
                  </td>
                  <td className="px-3 py-3 font-sans text-[11px] font-medium text-slate-600">
                    Asignado: {formatNumber(reconciliation.planMensualAsignado)} kWh
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Historial de planes mensuales registrados */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
          <h3 className="font-display text-xs font-semibold text-slate-900">
            Historial de planes mensuales registrados ({historyRows.length})
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="px-4 py-3">Período</th>
                <th className="px-4 py-3">Organismo</th>
                <th className="px-4 py-3 text-right">Plan Asignado (kWh)</th>
                <th className="px-4 py-3 text-right">Σ Plan Día (kWh)</th>
                <th className="px-4 py-3 text-right">Σ Plan Pico (kWh)</th>
                <th className="px-4 py-3 text-right">Σ Plan Total (kWh)</th>
                <th className="px-4 py-3 text-right">Diferencia (kWh)</th>
                <th className="px-4 py-3 text-center">Cuadre</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {historyRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-8 text-center text-slate-500">
                    Todavía no hay planes mensuales guardados. Configura un mes arriba y pulsa{' '}
                    <strong>Guardar plan</strong>.
                  </td>
                </tr>
              ) : (
                historyRows.map(({ plan, reconciliation: rec, serviceCount }) => {
                  const isActivePeriod =
                    plan.year === selectedYear && plan.month === selectedMonth;
                  return (
                    <tr
                      key={plan.id}
                      className={isActivePeriod ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {getMonthLabel(plan.month)} {plan.year}
                        <span className="ml-1.5 text-[11px] text-slate-400">
                          ({serviceCount} serv.)
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{plan.organismo || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatNumber(rec.planMensualAsignado)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(rec.sumaPlanDia)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(rec.sumaPlanPico)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#1E3A5F]">
                        {formatNumber(rec.sumaPlanTotal)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          rec.isBalanced ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {rec.diferencia > 0 ? '+' : ''}
                        {formatNumber(rec.diferencia)}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {rec.isBalanced ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Cuadrado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-800">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Descuadre
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => selectPeriod(plan.year, plan.month)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {isActivePeriod ? 'En edición' : 'Cargar / Editar'}
                          </button>
                          {!readOnly && (
                            <button
                              type="button"
                              aria-label={`Eliminar plan de ${getMonthLabel(plan.month)} ${plan.year}`}
                              onClick={() => setDeleteTarget(plan)}
                              className="rounded-md border border-red-200 bg-red-50 p-1 text-red-700 hover:bg-red-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de confirmación de eliminación */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Eliminar plan mensual de electricidad"
        subtitle={
          deleteTarget
            ? `${getMonthLabel(deleteTarget.month)} ${deleteTarget.year}`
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
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Eliminar plan mensual
            </button>
          </div>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600">
          Esta acción eliminará el plan mensual asignado (
          <strong className="font-mono text-slate-900">
            {deleteTarget ? formatNumber(deleteTarget.planMensualAsignado) : '0.00'} kWh
          </strong>
          ) y todo su desglose por servicio para ese mes en Firebase Firestore. Las autolecturas no
          se verán afectadas, pero las columnas de Plan en Bitácora volverán a mostrarse pendientes
          para ese período.
        </p>
      </Modal>
    </div>
  );
}
