import type {
  ChoferRecord,
  CombustibleRecord,
  GeneralesCatalogState,
  TarjetaCombustibleRecord,
  VehiculoRecord,
} from '../types/generales';

export interface PadronSourceRow {
  choferNombre: string;
  matricula: string;
  vehiculoEquipo: string;
  marca: string;
  modelo: string;
  tipoVehiculo: string;
  numeroTarjeta: string;
  suggestedFuelKind: 'diesel' | 'gasolina';
}

export const GENERALES_PADRON_ROWS: PadronSourceRow[] = [
  {
    choferNombre: 'Laritza Rivero Jorge',
    matricula: 'B240315',
    vehiculoEquipo: 'JEEP RURAL FOTÓN',
    marca: 'FOTÓN',
    modelo: 'Jeep Rural',
    tipoVehiculo: 'Jeep',
    numeroTarjeta: '2900',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Leonel Alonso Gómez',
    matricula: 'B072277',
    vehiculoEquipo: 'CAMIONETA GRAND TIGER',
    marca: '',
    modelo: 'Camioneta Grand Tiger',
    tipoVehiculo: 'Camioneta',
    numeroTarjeta: '0669',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'José Andrés Ulloa Valdés',
    matricula: 'B221760',
    vehiculoEquipo: 'CAMIÓN AUTOCARGABLE',
    marca: '',
    modelo: 'Camión Autocargable',
    tipoVehiculo: 'Camión autocargable',
    numeroTarjeta: '2356',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Rafael Flores Mederos',
    matricula: 'B250905',
    vehiculoEquipo: 'CAMION CISTERNA DONG FENG',
    marca: 'DONG FENG',
    modelo: 'Cisterna',
    tipoVehiculo: 'Camión cisterna',
    numeroTarjeta: '2413',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Adrián Martínez Vázquez',
    matricula: 'B250902',
    vehiculoEquipo: 'CAMION CISTERNA DONG FENG',
    marca: 'DONG FENG',
    modelo: 'Cisterna',
    tipoVehiculo: 'Camión cisterna',
    numeroTarjeta: '2631',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Iván Barbón Damas',
    matricula: 'B211475',
    vehiculoEquipo: 'CAMION CISTERNA ZIL-130',
    marca: 'ZIL',
    modelo: '130 Cisterna',
    tipoVehiculo: 'Camión cisterna',
    numeroTarjeta: '2680',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Sergio Félix Turruelles',
    matricula: 'B127697',
    vehiculoEquipo: 'CAMION LIMPIA FOSA JAC',
    marca: 'JAC',
    modelo: 'Limpia Fosa',
    tipoVehiculo: 'Camión limpia fosa',
    numeroTarjeta: '2698',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Sergio Félix Turruelles',
    matricula: 'B221829',
    vehiculoEquipo: 'CAMIÓN VOLTEO HOWO',
    marca: 'HOWO',
    modelo: 'Volteo',
    tipoVehiculo: 'Camión volteo',
    numeroTarjeta: '2827',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Javier Chafre Ramírez',
    matricula: 'B250904',
    vehiculoEquipo: 'CAMION ALTA PRESION DONG FENG',
    marca: 'DONG FENG',
    modelo: 'Alta Presión',
    tipoVehiculo: 'Camión alta presión',
    numeroTarjeta: '2843',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Darian González Espinosa',
    matricula: 'B072414',
    vehiculoEquipo: 'CAMION CISTERNA SINOTRUK',
    marca: 'SINOTRUK',
    modelo: 'Cisterna',
    tipoVehiculo: 'Camión cisterna',
    numeroTarjeta: '2656',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Yoel Otero Cruz',
    matricula: 'GS-026',
    vehiculoEquipo: 'GENERADOR ELÉCTRICO',
    marca: '',
    modelo: 'Generador Eléctrico',
    tipoVehiculo: 'Generador eléctrico',
    numeroTarjeta: '3462',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Leonel Hernández Molina',
    matricula: 'RPSN-092',
    vehiculoEquipo: 'RETRO PALA HIDROMEX',
    marca: 'HIDROMEX',
    modelo: 'Retro Pala',
    tipoVehiculo: 'Retroexcavadora',
    numeroTarjeta: '3470',
    suggestedFuelKind: 'diesel',
  },
  {
    choferNombre: 'Bárbara Méndez Trujillo',
    matricula: 'B258747',
    vehiculoEquipo: 'AUTO DE PASEO RIO',
    marca: '',
    modelo: 'Auto de paseo Rio',
    tipoVehiculo: 'Auto ligero',
    numeroTarjeta: '0586',
    suggestedFuelKind: 'gasolina',
  },
  {
    choferNombre: 'Iván Barbón Damas',
    matricula: 'B211475()',
    vehiculoEquipo: 'MOTOBOMBA',
    marca: '',
    modelo: 'Motobomba',
    tipoVehiculo: 'Motobomba',
    numeroTarjeta: '2706',
    suggestedFuelKind: 'gasolina',
  },
  {
    choferNombre: 'Darian González Espinosa',
    matricula: 'B072414()',
    vehiculoEquipo: 'MOTOBOMBA',
    marca: '',
    modelo: 'Motobomba',
    tipoVehiculo: 'Motobomba',
    numeroTarjeta: '0602',
    suggestedFuelKind: 'gasolina',
  },
  {
    choferNombre: 'José Carlos Mesa Herrera',
    matricula: 'B07934',
    vehiculoEquipo: 'MOTO LIFAN',
    marca: 'LIFAN',
    modelo: 'Moto',
    tipoVehiculo: 'Moto',
    numeroTarjeta: '2364',
    suggestedFuelKind: 'gasolina',
  },
  {
    choferNombre: 'Yanosky J. Acosta Castillero',
    matricula: 'B07935',
    vehiculoEquipo: 'MOTO LIFAN',
    marca: 'LIFAN',
    modelo: 'Moto',
    tipoVehiculo: 'Moto',
    numeroTarjeta: '2714',
    suggestedFuelKind: 'gasolina',
  },
];

export const PENDIENTE_OBSERVACION = 'Pendiente completar datos restantes.';

export function normalizePersonName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizePlate(value: string): string {
  // Conserva paréntesis para distinguir B211475() y B072414() de los camiones principales.
  return value.replace(/\s+/g, '').trim().toUpperCase();
}

export function normalizeCardNumber(value: string): string {
  return value.replace(/\s+/g, '').trim().toUpperCase();
}

export function suggestCombustibleId(
  kind: 'diesel' | 'gasolina',
  combustibles: CombustibleRecord[]
): string {
  if (combustibles.length === 0) return '';
  const ordered = [
    ...combustibles.filter((c) => c.estado === 'Vigente'),
    ...combustibles.filter((c) => c.estado !== 'Vigente'),
  ];
  const matcher =
    kind === 'diesel'
      ? (name: string) => /diesel|diésel|gasoil/i.test(name)
      : (name: string) => /gasolina|especial|motor|regular|b-?\s*83|b-?\s*90|b-?\s*94/i.test(name);

  return ordered.find((c) => matcher(c.nombre))?.id ?? ordered[0]?.id ?? '';
}

export function matchExistingChofer(
  choferNombre: string,
  existing: ChoferRecord[]
): ChoferRecord | undefined {
  const key = normalizePersonName(choferNombre);
  return existing.find((c) => normalizePersonName(c.nombreApellidos) === key);
}

export function matchExistingVehiculo(
  matricula: string,
  existing: VehiculoRecord[]
): VehiculoRecord | undefined {
  const key = normalizePlate(matricula);
  return existing.find((v) => normalizePlate(v.matricula) === key);
}

export function matchExistingTarjeta(
  numeroTarjeta: string,
  existing: TarjetaCombustibleRecord[]
): TarjetaCombustibleRecord | undefined {
  const key = normalizeCardNumber(numeroTarjeta);
  const exact = existing.find((t) => normalizeCardNumber(t.numeroTarjeta) === key);
  if (exact) return exact;

  // Si en Firebase ya existe el número completo de la tarjeta terminando en esos 4 dígitos,
  // vinculamos únicamente si la coincidencia es única para evitar errores.
  if (/^\d{4}$/.test(key)) {
    const suffixMatches = existing.filter((t) => {
      const digits = t.numeroTarjeta.replace(/\D/g, '');
      return digits.length > 4 && digits.endsWith(key);
    });
    if (suffixMatches.length === 1) return suffixMatches[0];
  }
  return undefined;
}

export interface PadronPreviewStats {
  uniqueChoferesTotal: number;
  choferesNuevos: number;
  choferesExistentes: number;
  vehiculosTotal: number;
  vehiculosNuevos: number;
  vehiculosExistentes: number;
  tarjetasTotal: number;
  tarjetasNuevas: number;
  tarjetasExistentes: number;
}

export function computePadronPreview(catalogs: GeneralesCatalogState): {
  uniqueChoferes: { nombre: string; existing?: ChoferRecord }[];
  rows: {
    source: PadronSourceRow;
    existingChofer?: ChoferRecord;
    existingVehiculo?: VehiculoRecord;
    existingTarjeta?: TarjetaCombustibleRecord;
  }[];
  stats: PadronPreviewStats;
} {
  const choferMap = new Map<string, { nombre: string; existing?: ChoferRecord }>();

  const rows = GENERALES_PADRON_ROWS.map((source) => {
    const existingChofer = matchExistingChofer(source.choferNombre, catalogs.choferes);
    const key = normalizePersonName(source.choferNombre);
    if (!choferMap.has(key)) {
      choferMap.set(key, { nombre: source.choferNombre, existing: existingChofer });
    }
    const existingVehiculo = matchExistingVehiculo(source.matricula, catalogs.vehiculos);
    const existingTarjeta = matchExistingTarjeta(source.numeroTarjeta, catalogs.tarjetas);
    return { source, existingChofer, existingVehiculo, existingTarjeta };
  });

  const uniqueChoferes = Array.from(choferMap.values());
  const choferesExistentes = uniqueChoferes.filter((c) => Boolean(c.existing)).length;
  const vehiculosExistentes = rows.filter((r) => Boolean(r.existingVehiculo)).length;
  const tarjetasExistentes = rows.filter((r) => Boolean(r.existingTarjeta)).length;

  return {
    uniqueChoferes,
    rows,
    stats: {
      uniqueChoferesTotal: uniqueChoferes.length,
      choferesNuevos: uniqueChoferes.length - choferesExistentes,
      choferesExistentes,
      vehiculosTotal: rows.length,
      vehiculosNuevos: rows.length - vehiculosExistentes,
      vehiculosExistentes,
      tarjetasTotal: rows.length,
      tarjetasNuevas: rows.length - tarjetasExistentes,
      tarjetasExistentes,
    },
  };
}
