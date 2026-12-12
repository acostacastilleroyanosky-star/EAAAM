import type { ServicioElectricoRecord } from '../types/generales';

export interface PresetMonthlyPlanTotal {
  month: number;
  label: string;
  planMensualAsignado: number;
}

export interface PresetServicioPlanEntry {
  servicioNombre: string;
  planDia: number;
  planPico: number;
  planTotal: number;
}

export interface PresetMonthServiceBreakdown {
  month: number;
  monthLabel: string;
  planMensualAsignado: number;
  items: PresetServicioPlanEntry[];
}

export const PRESET_PLANES_MENSUALES_ENE_OCT: PresetMonthlyPlanTotal[] = [
  { month: 1, label: 'Enero', planMensualAsignado: 225000 },
  { month: 2, label: 'Febrero', planMensualAsignado: 176581 },
  { month: 3, label: 'Marzo', planMensualAsignado: 172500 },
  { month: 4, label: 'Abril', planMensualAsignado: 172500 },
  { month: 5, label: 'Mayo', planMensualAsignado: 140000 },
  { month: 6, label: 'Junio', planMensualAsignado: 144677 },
  { month: 7, label: 'Julio', planMensualAsignado: 140000 },
  { month: 8, label: 'Agosto', planMensualAsignado: 161000 },
  { month: 9, label: 'Septiembre', planMensualAsignado: 120000 },
  { month: 10, label: 'Octubre', planMensualAsignado: 120000 },
];

export const PRESET_DESGLOSES_MENSUALES: Record<number, PresetMonthServiceBreakdown> = {
  1: {
    month: 1,
    monthLabel: 'Enero',
    planMensualAsignado: 225000,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 65000, planPico: 7000, planTotal: 72000 },
      { servicioNombre: 'Matienzo 3', planDia: 55677, planPico: 7000, planTotal: 62677 },
      { servicioNombre: 'Matienzo 4', planDia: 65000, planPico: 4000, planTotal: 69000 },
      { servicioNombre: 'PTR A4', planDia: 1500, planPico: 186, planTotal: 1686 },
      { servicioNombre: 'PTR A5', planDia: 2800, planPico: 280, planTotal: 3080 },
      { servicioNombre: 'PTR A6', planDia: 4063, planPico: 775, planTotal: 4838 },
      { servicioNombre: 'PTR A8', planDia: 700, planPico: 200, planTotal: 900 },
      { servicioNombre: 'Tanques QH', planDia: 60, planPico: 0, planTotal: 60 },
      { servicioNombre: 'Tanques Tinaja', planDia: 600, planPico: 109, planTotal: 709 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 7000, planPico: 0, planTotal: 7000 },
      { servicioNombre: 'Estación Km 271/2', planDia: 2500, planPico: 0, planTotal: 2500 },
      { servicioNombre: 'EBAR 1', planDia: 70, planPico: 16, planTotal: 86 },
      { servicioNombre: 'EBAR-A5', planDia: 169, planPico: 31, planTotal: 200 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 43, planPico: 50, planTotal: 93 },
      { servicioNombre: 'EBAR 4- A9', planDia: 60, planPico: 31, planTotal: 91 },
      { servicioNombre: 'EBAR 9.3', planDia: 30, planPico: 15, planTotal: 45 },
      { servicioNombre: 'EBAR 14', planDia: 35, planPico: 0, planTotal: 35 },
    ],
  },
  2: {
    month: 2,
    monthLabel: 'Febrero',
    planMensualAsignado: 176581,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 75400, planPico: 8500, planTotal: 83900 },
      { servicioNombre: 'Matienzo 3', planDia: 0, planPico: 0, planTotal: 0 },
      { servicioNombre: 'Matienzo 4', planDia: 65971, planPico: 5000, planTotal: 70971 },
      { servicioNombre: 'PTR A4', planDia: 1840, planPico: 150, planTotal: 1990 },
      { servicioNombre: 'PTR A5', planDia: 2800, planPico: 280, planTotal: 3080 },
      { servicioNombre: 'PTR A6', planDia: 3550, planPico: 650, planTotal: 4200 },
      { servicioNombre: 'PTR A8', planDia: 860, planPico: 140, planTotal: 1000 },
      { servicioNombre: 'Tanques QH', planDia: 300, planPico: 0, planTotal: 300 },
      { servicioNombre: 'Tanques Tinaja', planDia: 1370, planPico: 130, planTotal: 1500 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 4300, planPico: 0, planTotal: 4300 },
      { servicioNombre: 'Estación Km 271/2', planDia: 1700, planPico: 0, planTotal: 1700 },
      { servicioNombre: 'EBAR 1', planDia: 1080, planPico: 20, planTotal: 1100 },
      { servicioNombre: 'EBAR-A5', planDia: 1170, planPico: 30, planTotal: 1200 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 800, planPico: 60, planTotal: 860 },
      { servicioNombre: 'EBAR 4- A9', planDia: 142, planPico: 28, planTotal: 170 },
      { servicioNombre: 'EBAR 9.3', planDia: 230, planPico: 20, planTotal: 250 },
      { servicioNombre: 'EBAR 14', planDia: 60, planPico: 0, planTotal: 60 },
    ],
  },
  3: {
    month: 3,
    monthLabel: 'Marzo',
    planMensualAsignado: 172500,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 73000, planPico: 8500, planTotal: 81500 },
      { servicioNombre: 'Matienzo 3', planDia: 0, planPico: 0, planTotal: 0 },
      { servicioNombre: 'Matienzo 4', planDia: 65000, planPico: 5000, planTotal: 70000 },
      { servicioNombre: 'PTR A4', planDia: 1840, planPico: 150, planTotal: 1990 },
      { servicioNombre: 'PTR A5', planDia: 2800, planPico: 280, planTotal: 3080 },
      { servicioNombre: 'PTR A6', planDia: 3550, planPico: 650, planTotal: 4200 },
      { servicioNombre: 'PTR A8', planDia: 100, planPico: 40, planTotal: 140 },
      { servicioNombre: 'Tanques QH', planDia: 300, planPico: 0, planTotal: 300 },
      { servicioNombre: 'Tanques Tinaja', planDia: 1370, planPico: 130, planTotal: 1500 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 4300, planPico: 0, planTotal: 4300 },
      { servicioNombre: 'Estación Km 271/2', planDia: 1670, planPico: 0, planTotal: 1670 },
      { servicioNombre: 'EBAR 1', planDia: 1080, planPico: 20, planTotal: 1100 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 1170, planPico: 30, planTotal: 1200 },
      { servicioNombre: 'EBAR-A5', planDia: 1000, planPico: 60, planTotal: 1060 },
      { servicioNombre: 'EBAR 4- A9', planDia: 142, planPico: 28, planTotal: 170 },
      { servicioNombre: 'EBAR 9.3', planDia: 230, planPico: 20, planTotal: 250 },
      { servicioNombre: 'EBAR 14', planDia: 40, planPico: 0, planTotal: 40 },
    ],
  },
  4: {
    month: 4,
    monthLabel: 'Abril',
    planMensualAsignado: 172500,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 73000, planPico: 8500, planTotal: 81500 },
      { servicioNombre: 'Matienzo 3', planDia: 0, planPico: 0, planTotal: 0 },
      { servicioNombre: 'Matienzo 4', planDia: 65000, planPico: 5000, planTotal: 70000 },
      { servicioNombre: 'PTR A4', planDia: 1840, planPico: 150, planTotal: 1990 },
      { servicioNombre: 'PTR A5', planDia: 2800, planPico: 280, planTotal: 3080 },
      { servicioNombre: 'PTR A6', planDia: 3550, planPico: 650, planTotal: 4200 },
      { servicioNombre: 'PTR A8', planDia: 100, planPico: 40, planTotal: 140 },
      { servicioNombre: 'Tanques QH', planDia: 300, planPico: 0, planTotal: 300 },
      { servicioNombre: 'Tanques Tinaja', planDia: 1370, planPico: 130, planTotal: 1500 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 4300, planPico: 0, planTotal: 4300 },
      { servicioNombre: 'Estación Km 271/2', planDia: 1670, planPico: 0, planTotal: 1670 },
      { servicioNombre: 'EBAR 1', planDia: 1080, planPico: 20, planTotal: 1100 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 1170, planPico: 30, planTotal: 1200 },
      { servicioNombre: 'EBAR-A5', planDia: 1000, planPico: 60, planTotal: 1060 },
      { servicioNombre: 'EBAR 4- A9', planDia: 142, planPico: 28, planTotal: 170 },
      { servicioNombre: 'EBAR 9.3', planDia: 230, planPico: 20, planTotal: 250 },
      { servicioNombre: 'EBAR 14', planDia: 40, planPico: 0, planTotal: 40 },
    ],
  },
  5: {
    month: 5,
    monthLabel: 'Mayo',
    planMensualAsignado: 140000,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 54500, planPico: 8500, planTotal: 63000 },
      { servicioNombre: 'Matienzo 3', planDia: 0, planPico: 0, planTotal: 0 },
      { servicioNombre: 'Matienzo 4', planDia: 50170, planPico: 5000, planTotal: 55170 },
      { servicioNombre: 'PTR A4', planDia: 2000, planPico: 150, planTotal: 2150 },
      { servicioNombre: 'PTR A5', planDia: 2800, planPico: 280, planTotal: 3080 },
      { servicioNombre: 'PTR A6', planDia: 4050, planPico: 650, planTotal: 4700 },
      { servicioNombre: 'PTR A8', planDia: 120, planPico: 40, planTotal: 160 },
      { servicioNombre: 'Tanques QH', planDia: 300, planPico: 0, planTotal: 300 },
      { servicioNombre: 'Tanques Tinaja', planDia: 1370, planPico: 130, planTotal: 1500 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 4300, planPico: 0, planTotal: 4300 },
      { servicioNombre: 'Estación Km 271/2', planDia: 1670, planPico: 0, planTotal: 1670 },
      { servicioNombre: 'EBAR 1', planDia: 1080, planPico: 20, planTotal: 1100 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 1220, planPico: 30, planTotal: 1250 },
      { servicioNombre: 'EBAR-A5', planDia: 1100, planPico: 60, planTotal: 1160 },
      { servicioNombre: 'EBAR 4- A9', planDia: 150, planPico: 30, planTotal: 180 },
      { servicioNombre: 'EBAR 9.3', planDia: 230, planPico: 20, planTotal: 250 },
      { servicioNombre: 'EBAR 14', planDia: 30, planPico: 0, planTotal: 30 },
    ],
  },
  6: {
    month: 6,
    monthLabel: 'Junio',
    planMensualAsignado: 144677,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 56188, planPico: 8500, planTotal: 64688 },
      { servicioNombre: 'Matienzo 3', planDia: 0, planPico: 0, planTotal: 0 },
      { servicioNombre: 'Matienzo 4', planDia: 51859, planPico: 5000, planTotal: 56859 },
      { servicioNombre: 'PTR A4', planDia: 2500, planPico: 220, planTotal: 2720 },
      { servicioNombre: 'PTR A5', planDia: 2800, planPico: 280, planTotal: 3080 },
      { servicioNombre: 'PTR A6', planDia: 4350, planPico: 650, planTotal: 5000 },
      { servicioNombre: 'PTR A8', planDia: 420, planPico: 70, planTotal: 490 },
      { servicioNombre: 'Tanques QH', planDia: 300, planPico: 0, planTotal: 300 },
      { servicioNombre: 'Tanques Tinaja', planDia: 1370, planPico: 130, planTotal: 1500 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 4300, planPico: 0, planTotal: 4300 },
      { servicioNombre: 'Estación Km 271/2', planDia: 1670, planPico: 0, planTotal: 1670 },
      { servicioNombre: 'EBAR 1', planDia: 1180, planPico: 20, planTotal: 1200 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 1220, planPico: 30, planTotal: 1250 },
      { servicioNombre: 'EBAR-A5', planDia: 1100, planPico: 60, planTotal: 1160 },
      { servicioNombre: 'EBAR 4- A9', planDia: 150, planPico: 30, planTotal: 180 },
      { servicioNombre: 'EBAR 9.3', planDia: 230, planPico: 20, planTotal: 250 },
      { servicioNombre: 'EBAR 14', planDia: 30, planPico: 0, planTotal: 30 },
    ],
  },
  7: {
    month: 7,
    monthLabel: 'Julio',
    planMensualAsignado: 140000,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 50830, planPico: 8500, planTotal: 59330 },
      { servicioNombre: 'Matienzo 3', planDia: 0, planPico: 0, planTotal: 0 },
      { servicioNombre: 'Matienzo 4', planDia: 51000, planPico: 5000, planTotal: 56000 },
      { servicioNombre: 'PTR A4', planDia: 2500, planPico: 220, planTotal: 2720 },
      { servicioNombre: 'PTR A5', planDia: 3100, planPico: 280, planTotal: 3380 },
      { servicioNombre: 'PTR A6', planDia: 4350, planPico: 650, planTotal: 5000 },
      { servicioNombre: 'PTR A8', planDia: 610, planPico: 90, planTotal: 700 },
      { servicioNombre: 'Tanques QH', planDia: 300, planPico: 0, planTotal: 300 },
      { servicioNombre: 'Tanques Tinaja', planDia: 1370, planPico: 130, planTotal: 1500 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 4300, planPico: 0, planTotal: 4300 },
      { servicioNombre: 'Estación Km 271/2', planDia: 2700, planPico: 0, planTotal: 2700 },
      { servicioNombre: 'EBAR 1', planDia: 1180, planPico: 20, planTotal: 1200 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 1220, planPico: 30, planTotal: 1250 },
      { servicioNombre: 'EBAR-A5', planDia: 1100, planPico: 60, planTotal: 1160 },
      { servicioNombre: 'EBAR 4- A9', planDia: 150, planPico: 30, planTotal: 180 },
      { servicioNombre: 'EBAR 9.3', planDia: 230, planPico: 20, planTotal: 250 },
      { servicioNombre: 'EBAR 14', planDia: 30, planPico: 0, planTotal: 30 },
    ],
  },
  8: {
    month: 8,
    monthLabel: 'Agosto',
    planMensualAsignado: 161000,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 56590, planPico: 9500, planTotal: 66090 },
      { servicioNombre: 'Matienzo 3', planDia: 0, planPico: 0, planTotal: 0 },
      { servicioNombre: 'Matienzo 4', planDia: 56500, planPico: 9500, planTotal: 66000 },
      { servicioNombre: 'PTR A4', planDia: 3000, planPico: 250, planTotal: 3250 },
      { servicioNombre: 'PTR A5', planDia: 3600, planPico: 320, planTotal: 3920 },
      { servicioNombre: 'PTR A6', planDia: 5100, planPico: 250, planTotal: 5350 },
      { servicioNombre: 'PTR A8', planDia: 1000, planPico: 200, planTotal: 1200 },
      { servicioNombre: 'Tanques QH', planDia: 330, planPico: 0, planTotal: 330 },
      { servicioNombre: 'Tanques Tinaja', planDia: 1370, planPico: 130, planTotal: 1500 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 4800, planPico: 0, planTotal: 4800 },
      { servicioNombre: 'Estación Km 271/2', planDia: 3000, planPico: 0, planTotal: 3000 },
      { servicioNombre: 'EBAR 1', planDia: 2000, planPico: 20, planTotal: 2020 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 1500, planPico: 30, planTotal: 1530 },
      { servicioNombre: 'EBAR-A5', planDia: 1400, planPico: 40, planTotal: 1440 },
      { servicioNombre: 'EBAR 4- A9', planDia: 200, planPico: 20, planTotal: 220 },
      { servicioNombre: 'EBAR 9.3', planDia: 300, planPico: 10, planTotal: 310 },
      { servicioNombre: 'EBAR 14', planDia: 40, planPico: 0, planTotal: 40 },
    ],
  },
  9: {
    month: 9,
    monthLabel: 'Septiembre',
    planMensualAsignado: 120000,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 35390, planPico: 9500, planTotal: 44890 },
      { servicioNombre: 'Matienzo 3', planDia: 0, planPico: 0, planTotal: 0 },
      { servicioNombre: 'Matienzo 4', planDia: 35000, planPico: 9500, planTotal: 44500 },
      { servicioNombre: 'PTR A4', planDia: 3000, planPico: 250, planTotal: 3250 },
      { servicioNombre: 'PTR A5', planDia: 3600, planPico: 320, planTotal: 3920 },
      { servicioNombre: 'PTR A6', planDia: 5100, planPico: 250, planTotal: 5350 },
      { servicioNombre: 'PTR A8', planDia: 1000, planPico: 200, planTotal: 1200 },
      { servicioNombre: 'Tanques QH', planDia: 330, planPico: 0, planTotal: 330 },
      { servicioNombre: 'Tanques Tinaja', planDia: 1370, planPico: 130, planTotal: 1500 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 5700, planPico: 0, planTotal: 5700 },
      { servicioNombre: 'Estación Km 271/2', planDia: 3800, planPico: 0, planTotal: 3800 },
      { servicioNombre: 'EBAR 1', planDia: 2000, planPico: 20, planTotal: 2020 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 1500, planPico: 30, planTotal: 1530 },
      { servicioNombre: 'EBAR-A5', planDia: 1400, planPico: 40, planTotal: 1440 },
      { servicioNombre: 'EBAR 4- A9', planDia: 200, planPico: 20, planTotal: 220 },
      { servicioNombre: 'EBAR 9.3', planDia: 300, planPico: 10, planTotal: 310 },
      { servicioNombre: 'EBAR 14', planDia: 40, planPico: 0, planTotal: 40 },
    ],
  },
  10: {
    month: 10,
    monthLabel: 'Octubre',
    planMensualAsignado: 120000,
    items: [
      { servicioNombre: 'Matienzo 1 y 2', planDia: 35390, planPico: 9500, planTotal: 44890 },
      { servicioNombre: 'Matienzo 3', planDia: 0, planPico: 0, planTotal: 0 },
      { servicioNombre: 'Matienzo 4', planDia: 35000, planPico: 9500, planTotal: 44500 },
      { servicioNombre: 'PTR A4', planDia: 3000, planPico: 250, planTotal: 3250 },
      { servicioNombre: 'PTR A5', planDia: 3600, planPico: 320, planTotal: 3920 },
      { servicioNombre: 'PTR A6', planDia: 5100, planPico: 250, planTotal: 5350 },
      { servicioNombre: 'PTR A8', planDia: 1000, planPico: 200, planTotal: 1200 },
      { servicioNombre: 'Tanques QH', planDia: 330, planPico: 0, planTotal: 330 },
      { servicioNombre: 'Tanques Tinaja', planDia: 1370, planPico: 130, planTotal: 1500 },
      { servicioNombre: 'Estación 1000 Cap', planDia: 5700, planPico: 0, planTotal: 5700 },
      { servicioNombre: 'Estación Km 271/2', planDia: 3800, planPico: 0, planTotal: 3800 },
      { servicioNombre: 'EBAR 1', planDia: 2000, planPico: 20, planTotal: 2020 },
      { servicioNombre: 'EBAR 2 y 3-A8', planDia: 1500, planPico: 30, planTotal: 1530 },
      { servicioNombre: 'EBAR-A5', planDia: 1400, planPico: 40, planTotal: 1440 },
      { servicioNombre: 'EBAR 4- A9', planDia: 200, planPico: 20, planTotal: 220 },
      { servicioNombre: 'EBAR 9.3', planDia: 300, planPico: 10, planTotal: 310 },
      { servicioNombre: 'EBAR 14', planDia: 40, planPico: 0, planTotal: 40 },
    ],
  },
};

function normalizeBase(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAlnum(name: string): string {
  return normalizeBase(name).replace(/[^a-z0-9/]/g, '');
}

export function findMatchingServiceForPreset(
  presetName: string,
  services: ServicioElectricoRecord[]
): ServicioElectricoRecord | undefined {
  const exactRaw = presetName.trim().toLowerCase();
  const byExact = services.find((s) => s.nombreServicio.trim().toLowerCase() === exactRaw);
  if (byExact) return byExact;

  const targetBase = normalizeBase(presetName);
  const byBase = services.find((s) => normalizeBase(s.nombreServicio) === targetBase);
  if (byBase) return byBase;

  const targetAlnum = normalizeAlnum(presetName);
  return services.find((s) => normalizeAlnum(s.nombreServicio) === targetAlnum);
}
