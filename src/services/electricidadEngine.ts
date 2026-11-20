import type { AutolecturaRecord, ComputedAutolectura } from '../types/electricidad';
import type { ServicioElectricoRecord } from '../types/generales';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sortReadingsChronologically(
  readings: AutolecturaRecord[]
): AutolecturaRecord[] {
  return [...readings].sort((a, b) => {
    const byDate = a.fecha.localeCompare(b.fecha);
    if (byDate !== 0) return byDate;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

/**
 * Calcula variaciones entre lecturas acumuladas consecutivas de un servicio.
 * No altera registros históricos ni asume fórmulas de facturación eléctrica.
 */
export function computeServiceReadingChain(
  readings: AutolecturaRecord[],
  servicioId: string
): ComputedAutolectura[] {
  const ordered = sortReadingsChronologically(
    readings.filter((r) => r.servicioId === servicioId)
  );

  return ordered.map((current, index) => {
    if (index === 0) {
      return {
        ...current,
        variation: {
          hasPrevious: false,
          previousFecha: null,
          deltaPico: null,
          deltaDia: null,
          deltaMadrugada: null,
          deltaReactivo: null,
          deltaActivaTotal: null,
          hasNegativeDelta: false,
        },
      };
    }

    const prev = ordered[index - 1];
    const deltaPico = round2(current.lecturaPico - prev.lecturaPico);
    const deltaDia = round2(current.lecturaDia - prev.lecturaDia);
    const deltaMadrugada = round2(current.lecturaMadrugada - prev.lecturaMadrugada);
    const deltaReactivo = round2(current.lecturaReactivo - prev.lecturaReactivo);
    const hasNegativeDelta =
      deltaPico < 0 || deltaDia < 0 || deltaMadrugada < 0 || deltaReactivo < 0;

    return {
      ...current,
      variation: {
        hasPrevious: true,
        previousFecha: prev.fecha,
        deltaPico,
        deltaDia,
        deltaMadrugada,
        deltaReactivo,
        deltaActivaTotal: hasNegativeDelta
          ? null
          : round2(deltaPico + deltaDia + deltaMadrugada),
        hasNegativeDelta,
      },
    };
  });
}

export function computeAllReadingsWithVariations(
  services: ServicioElectricoRecord[],
  readings: AutolecturaRecord[]
): Map<string, ComputedAutolectura> {
  const map = new Map<string, ComputedAutolectura>();
  for (const service of services) {
    const chain = computeServiceReadingChain(readings, service.id);
    for (const item of chain) {
      map.set(item.id, item);
    }
  }
  return map;
}

export function validateAutolectura(params: {
  candidate: {
    id?: string;
    servicioId: string;
    fecha: string;
    lecturaPico: number;
    lecturaDia: number;
    lecturaMadrugada: number;
    lecturaReactivo: number;
  };
  services: ServicioElectricoRecord[];
  existingReadings: AutolecturaRecord[];
}): { valid: boolean; errors: Record<string, string> } {
  const { candidate, services, existingReadings } = params;
  const errors: Record<string, string> = {};

  const serviceExists = services.some((s) => s.id === candidate.servicioId);
  if (!candidate.servicioId || !serviceExists) {
    errors.servicioId = 'Selecciona un servicio eléctrico válido registrado en Generales.';
  }

  if (!candidate.fecha) {
    errors.fecha = 'La fecha de lectura es obligatoria.';
  }

  if (
    candidate.servicioId &&
    candidate.fecha &&
    existingReadings.some(
      (r) =>
        r.id !== candidate.id &&
        r.servicioId === candidate.servicioId &&
        r.fecha === candidate.fecha
    )
  ) {
    errors.fecha =
      'Ya existe una autolectura registrada para este servicio en esa fecha. Edita el registro existente si necesitas corregirlo.';
  }

  if (Number.isNaN(candidate.lecturaPico) || candidate.lecturaPico < 0) {
    errors.lecturaPico = 'La lectura de pico debe ser un número mayor o igual a 0.';
  }
  if (Number.isNaN(candidate.lecturaDia) || candidate.lecturaDia < 0) {
    errors.lecturaDia = 'La lectura de día debe ser un número mayor o igual a 0.';
  }
  if (Number.isNaN(candidate.lecturaMadrugada) || candidate.lecturaMadrugada < 0) {
    errors.lecturaMadrugada = 'La lectura de madrugada debe ser un número mayor o igual a 0.';
  }
  if (Number.isNaN(candidate.lecturaReactivo) || candidate.lecturaReactivo < 0) {
    errors.lecturaReactivo = 'La lectura de reactivo debe ser un número mayor o igual a 0.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function compareTwoReadings(
  base: AutolecturaRecord,
  target: AutolecturaRecord
) {
  const diffPico = round2(target.lecturaPico - base.lecturaPico);
  const diffDia = round2(target.lecturaDia - base.lecturaDia);
  const diffMadrugada = round2(target.lecturaMadrugada - base.lecturaMadrugada);
  const diffReactivo = round2(target.lecturaReactivo - base.lecturaReactivo);
  const hasNegative =
    diffPico < 0 || diffDia < 0 || diffMadrugada < 0 || diffReactivo < 0;

  return {
    diffPico,
    diffDia,
    diffMadrugada,
    diffReactivo,
    diffActivaTotal: hasNegative ? null : round2(diffPico + diffDia + diffMadrugada),
    hasNegative,
  };
}
