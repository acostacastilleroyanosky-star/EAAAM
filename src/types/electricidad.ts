export interface AutolecturaRecord {
  id: string;
  servicioId: string;
  fecha: string; // YYYY-MM-DD
  createdAt: string; // ISO timestamp
  lecturaPico: number;
  lecturaDia: number;
  lecturaMadrugada: number;
  lecturaReactivo: number;
  observaciones: string;
}

export interface ReadingVariation {
  hasPrevious: boolean;
  previousFecha: string | null;
  deltaPico: number | null;
  deltaDia: number | null;
  deltaMadrugada: number | null;
  deltaReactivo: number | null;
  deltaActivaTotal: number | null;
  hasNegativeDelta: boolean;
}

export interface ComputedAutolectura extends AutolecturaRecord {
  variation: ReadingVariation;
}
