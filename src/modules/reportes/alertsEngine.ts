import { useEffect, useMemo, useState } from 'react';
import { useAppData } from '../../context/AppDataContext';
import type {
  CombustibleRecord,
  TarjetaCombustibleRecord,
  TarjetaEstado,
  VehiculoRecord,
} from '../../types/generales';

export type AlertSeverity = 'warning' | 'danger' | 'info';

export interface ExpiringCardAlertItem {
  id: string;
  numeroTarjeta: string;
  combustibleNombre: string;
  vehiculoId: string | null;
  vehiculoMatricula: string;
  vehiculoDetalle: string;
  estado: TarjetaEstado;
  fechaVencimiento: string;
  fechaVencimientoFormatted: string;
  daysRemaining: number;
  observaciones: string;
}

export interface SystemAlertGroupSummary {
  id: 'tarjetas_por_vencer';
  title: string;
  description: string;
  count: number;
  severity: AlertSeverity;
  periodLabel: string;
}

export interface SystemAlertsResult {
  nextMonthYear: number;
  nextMonthNumber: number;
  nextMonthLabel: string;
  currentDateKey: string;
  expiringCards: ExpiringCardAlertItem[];
  groups: SystemAlertGroupSummary[];
  /** Cantidad total de alertas individuales que requieren atención. */
  totalCount: number;
  /** Cantidad de reglas/categorías de alerta actualmente activas (con al menos 1 caso). */
  activeGroupCount: number;
}

const SPANISH_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export function getNextCalendarMonth(now: Date): {
  year: number;
  month: number;
  label: string;
} {
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1..12
  if (currentMonth >= 12) {
    return {
      year: currentYear + 1,
      month: 1,
      label: `${SPANISH_MONTHS[0]} ${currentYear + 1}`,
    };
  }
  const nextMonth = currentMonth + 1;
  return {
    year: currentYear,
    month: nextMonth,
    label: `${SPANISH_MONTHS[nextMonth - 1]} ${currentYear}`,
  };
}

/**
 * Parsea fechas YYYY-MM-DD en calendario local sin desfase UTC.
 */
export function parseIsoDateParts(raw: string): { year: number; month: number; day: number } | null {
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatIsoDateEs(raw: string): string {
  const parts = parseIsoDateParts(raw);
  if (!parts) return raw || '—';
  const dd = String(parts.day).padStart(2, '0');
  const mm = String(parts.month).padStart(2, '0');
  return `${dd}/${mm}/${parts.year}`;
}

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeSystemAlerts(input: {
  tarjetas: TarjetaCombustibleRecord[];
  vehiculos: VehiculoRecord[];
  combustible: CombustibleRecord[];
  now?: Date;
}): SystemAlertsResult {
  const now = input.now ?? new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const currentDateKey = getLocalDayKey(todayMidnight);
  const nextMonth = getNextCalendarMonth(todayMidnight);

  const fuelById = new Map(input.combustible.map((f) => [f.id, f.nombre]));
  const vehicleById = new Map(input.vehiculos.map((v) => [v.id, v]));

  const expiringCards: ExpiringCardAlertItem[] = [];

  for (const card of input.tarjetas) {
    // Excluir tarjetas ya dadas de baja/inactivas o marcadas como vencidas.
    if (card.estado === 'Inactiva' || card.estado === 'Vencida') continue;

    const parts = parseIsoDateParts(card.fechaVencimiento);
    if (!parts) continue;
    if (parts.year !== nextMonth.year || parts.month !== nextMonth.month) continue;

    const expiryDate = new Date(parts.year, parts.month - 1, parts.day);
    const diffMs = expiryDate.getTime() - todayMidnight.getTime();
    const daysRemaining = Math.round(diffMs / 86_400_000);

    const vehicle = card.vehiculoId ? vehicleById.get(card.vehiculoId) : undefined;
    const vehiculoDetalle = vehicle
      ? [vehicle.marca, vehicle.modelo].filter(Boolean).join(' ')
      : '';

    expiringCards.push({
      id: card.id,
      numeroTarjeta: card.numeroTarjeta,
      combustibleNombre: fuelById.get(card.combustibleId) ?? '—',
      vehiculoId: card.vehiculoId,
      vehiculoMatricula: vehicle?.matricula ?? 'Sin vehículo asociado',
      vehiculoDetalle,
      estado: card.estado,
      fechaVencimiento: card.fechaVencimiento,
      fechaVencimientoFormatted: formatIsoDateEs(card.fechaVencimiento),
      daysRemaining,
      observaciones: card.observaciones,
    });
  }

  expiringCards.sort((a, b) => {
    const cmpDate = a.fechaVencimiento.localeCompare(b.fechaVencimiento);
    if (cmpDate !== 0) return cmpDate;
    return a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es');
  });

  const groups: SystemAlertGroupSummary[] = [
    {
      id: 'tarjetas_por_vencer',
      title: 'Tarjetas próximas a vencerse',
      description: `Tarjetas de combustible cuya fecha de vencimiento cae en ${nextMonth.label}.`,
      count: expiringCards.length,
      severity: expiringCards.some((c) => c.daysRemaining <= 15) ? 'danger' : 'warning',
      periodLabel: nextMonth.label,
    },
  ];

  const totalCount = groups.reduce((acc, g) => acc + g.count, 0);
  const activeGroupCount = groups.filter((g) => g.count > 0).length;

  return {
    nextMonthYear: nextMonth.year,
    nextMonthNumber: nextMonth.month,
    nextMonthLabel: nextMonth.label,
    currentDateKey,
    expiringCards,
    groups,
    totalCount,
    activeGroupCount,
  };
}

/**
 * Hook reactivo que calcula las alertas globales del sistema desde los datos ya cargados.
 * Se actualiza si cambia la fecha del calendario (cambio de día o de mes).
 */
export function useSystemAlerts(): SystemAlertsResult {
  const { catalogs } = useAppData();
  const [dayKey, setDayKey] = useState<string>(() => getLocalDayKey(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = getLocalDayKey(new Date());
      setDayKey((prev) => (prev === next ? prev : next));
    }, 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  return useMemo(() => {
    const [y, m, d] = dayKey.split('-').map(Number);
    const now = new Date(y, (m || 1) - 1, d || 1);
    return computeSystemAlerts({
      tarjetas: catalogs.tarjetas,
      vehiculos: catalogs.vehiculos,
      combustible: catalogs.combustible,
      now,
    });
  }, [catalogs.tarjetas, catalogs.vehiculos, catalogs.combustible, dayKey]);
}
