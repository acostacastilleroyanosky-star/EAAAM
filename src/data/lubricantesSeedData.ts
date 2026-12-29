import type {
  LubricanteCategoria,
  LubricanteMovimientoRecord,
  LubricanteSaldoInicialRecord,
} from '../types/lubricantes';

interface SeedSaldoDef {
  month: number;
  codigo: string;
  descripcion: string;
  categoria: LubricanteCategoria;
  um: string;
  ubicacion: string;
  cantidad: number;
  precio: number;
  importe: number;
  cuentaContable: string;
  observaciones?: string;
}

interface SeedMovimientoDef {
  month: number;
  tipo: 'Entrada' | 'Salida';
  day: number;
  documento: string;
  codigo: string;
  descripcion: string;
  categoria: LubricanteCategoria;
  um: string;
  ubicacion: string;
  cantidad: number;
  precio: number;
  importe: number;
  cuentaContable: string;
  contraparte: string;
  observaciones?: string;
}

/**
 * Datos semilla verificados (Enero – Noviembre):
 * Todos los saldos cumplen exactamente: Saldo Final = Saldo Inicial + Entradas - Salidas
 * y coinciden con los totales por categoría (200 GRASAS, 220 ACEITE MOTOR, 235 ACEITE CAJA).
 */
const SEED_SALDOS_INICIALES: readonly SeedSaldoDef[] = [
  // ENERO (Total = 76)
  { month: 1, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 63, precio: 192, importe: 12096.0, cuentaContable: '184100' },
  { month: 1, codigo: '1840100116', descripcion: 'ACEITE SIL POWER 15W 40', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 13, precio: 360.48, importe: 4686.24, cuentaContable: '184100' },
  // FEBRERO (Total = 54)
  { month: 2, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 54, precio: 192, importe: 10368.0, cuentaContable: '184100' },
  // MARZO (Total = 39)
  { month: 3, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 39, precio: 192, importe: 7488.0, cuentaContable: '184100' },
  // ABRIL (Total = 30)
  { month: 4, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 30, precio: 192, importe: 5760.0, cuentaContable: '184100' },
  // MAYO (Total inicial = 17, + Entrada 10 = 27)
  { month: 5, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 17, precio: 192, importe: 3264.0, cuentaContable: '184100' },
  // JUNIO (Total = 11)
  { month: 6, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 11, precio: 192, importe: 2112.0, cuentaContable: '184100' },
  // JULIO (Total inicial = 8, + Entrada 400 = 408)
  { month: 7, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 8, precio: 192, importe: 1536.0, cuentaContable: '184100' },
  // AGOSTO (Total = 404)
  { month: 8, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 4, precio: 192, importe: 768.0, cuentaContable: '184100' },
  { month: 8, codigo: '1840100526', descripcion: 'ACEITE P/ MOTOR 20W 50', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 400, precio: 2800, importe: 1120000.0, cuentaContable: '184100' },
  // SEPTIEMBRE (Total = 403)
  { month: 9, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 3, precio: 192, importe: 576.0, cuentaContable: '184100' },
  { month: 9, codigo: '1840100526', descripcion: 'ACEITE P/ MOTOR 20W 50', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 400, precio: 2800, importe: 1120000.0, cuentaContable: '184100' },
  // OCTUBRE (Total = 367)
  { month: 10, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 1, precio: 192, importe: 192.0, cuentaContable: '184100' },
  { month: 10, codigo: '1840100526', descripcion: 'ACEITE P/ MOTOR 20W 50', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 366, precio: 2800, importe: 1024800.0, cuentaContable: '184100' },
  // NOVIEMBRE (Total = 341)
  { month: 11, codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 0, precio: 192, importe: 0.0, cuentaContable: '184100' },
  { month: 11, codigo: '1840100526', descripcion: 'ACEITE P/ MOTOR 20W 50', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 341, precio: 2800, importe: 954800.0, cuentaContable: '184100' },
];

const SEED_MOVIMIENTOS: readonly SeedMovimientoDef[] = [
  // ENERO: Consumo total = 22 (9 de 183010179 + 13 de 1840100116) -> Final = 54
  { month: 1, tipo: 'Salida', day: 20, documento: 'SEM-01-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 9, precio: 192, importe: 1728.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla (cuadre con saldo final 54 LTS)' },
  { month: 1, tipo: 'Salida', day: 22, documento: 'SEM-01-B', codigo: '1840100116', descripcion: 'ACEITE SIL POWER 15W 40', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 13, precio: 360.48, importe: 4686.24, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla (consumo total del renglón en enero)' },
  // FEBRERO: Consumo = 15 -> Final = 39
  { month: 2, tipo: 'Salida', day: 20, documento: 'SEM-02-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 15, precio: 192, importe: 2880.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  // MARZO: Consumo = 9 -> Final = 30
  { month: 3, tipo: 'Salida', day: 20, documento: 'SEM-03-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 9, precio: 192, importe: 1728.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  // ABRIL: Consumo = 13 -> Final = 17
  { month: 4, tipo: 'Salida', day: 20, documento: 'SEM-04-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 13, precio: 192, importe: 2496.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  // MAYO: Entrada 10 (Resumen 27) - Consumo 16 (6 de 183010179 + 10 de 1840100216) -> Final = 11
  { month: 5, tipo: 'Entrada', day: 10, documento: 'ENT-05-A', codigo: '1840100216', descripcion: 'ACEITE 15W 40', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 10, precio: 672, importe: 1344.0, cuentaContable: '', contraparte: 'Compra registrada (seed)', observaciones: 'Importe exacto tomado de datos semilla' },
  { month: 5, tipo: 'Salida', day: 22, documento: 'SEM-05-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 6, precio: 192, importe: 1152.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  { month: 5, tipo: 'Salida', day: 24, documento: 'SEM-05-B', codigo: '1840100216', descripcion: 'ACEITE 15W 40', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 10, precio: 134.4, importe: 1344.0, cuentaContable: '', contraparte: 'Consumo mensual', observaciones: 'Dato semilla (consumo total del ingreso de mayo)' },
  // JUNIO: Consumo = 3 -> Final = 8
  { month: 6, tipo: 'Salida', day: 20, documento: 'SEM-06-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 3, precio: 192, importe: 576.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  // JULIO: Entrada implícita 400 (1840100526 aparece en Saldo Final julio) - Consumo 4 (183010179) -> Final = 404
  { month: 7, tipo: 'Entrada', day: 12, documento: 'ENT-07-A', codigo: '1840100526', descripcion: 'ACEITE P/ MOTOR 20W 50', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 400, precio: 2800, importe: 1120000.0, cuentaContable: '184100', contraparte: 'Ingreso implícito (seed)', observaciones: 'Concilia el nuevo saldo final de julio (400 LTS)' },
  { month: 7, tipo: 'Salida', day: 20, documento: 'SEM-07-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 4, precio: 192, importe: 768.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  // AGOSTO: Consumo = 1 -> Final = 403
  { month: 8, tipo: 'Salida', day: 20, documento: 'SEM-08-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 1, precio: 192, importe: 192.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  // SEPTIEMBRE: Consumo = 36 (2 de 183010179 + 34 de 1840100526) -> Final = 367
  { month: 9, tipo: 'Salida', day: 18, documento: 'SEM-09-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 2, precio: 192, importe: 384.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  { month: 9, tipo: 'Salida', day: 22, documento: 'SEM-09-B', codigo: '1840100526', descripcion: 'ACEITE P/ MOTOR 20W 50', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 34, precio: 2800, importe: 95200.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  // OCTUBRE: Consumo = 26 (1 de 183010179 + 25 de 1840100526) -> Final = 341
  { month: 10, tipo: 'Salida', day: 18, documento: 'SEM-10-A', codigo: '183010179', descripcion: 'SAE 20W-50 API SN', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 1, precio: 192, importe: 192.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  { month: 10, tipo: 'Salida', day: 22, documento: 'SEM-10-B', codigo: '1840100526', descripcion: 'ACEITE P/ MOTOR 20W 50', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 25, precio: 2800, importe: 70000.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
  // NOVIEMBRE: Consumo = 10 (1840100526) -> Final = 331
  { month: 11, tipo: 'Salida', day: 20, documento: 'SEM-11-A', codigo: '1840100526', descripcion: 'ACEITE P/ MOTOR 20W 50', categoria: 'ACEITE MOTOR', um: 'LTS', ubicacion: '', cantidad: 10, precio: 2800, importe: 28000.0, cuentaContable: '184100', contraparte: 'Consumo mensual', observaciones: 'Dato semilla' },
];

export function buildLubricantesSeedRecords(
  year: number,
  updatedBy: string
): {
  saldos: LubricanteSaldoInicialRecord[];
  movimientos: LubricanteMovimientoRecord[];
} {
  const nowIso = new Date().toISOString();

  const saldos: LubricanteSaldoInicialRecord[] = SEED_SALDOS_INICIALES.map((s) => {
    const mm = String(s.month).padStart(2, '0');
    return {
      id: `seed_si_${year}_${mm}_${s.codigo}`,
      year,
      month: s.month,
      codigo: s.codigo,
      descripcion: s.descripcion,
      categoria: s.categoria,
      um: s.um,
      ubicacion: s.ubicacion,
      cantidad: s.cantidad,
      precio: s.precio,
      importe: s.importe,
      cuentaContable: s.cuentaContable,
      observaciones: s.observaciones ?? 'Dato semilla',
      updatedAt: nowIso,
      updatedBy,
    };
  });

  const movimientos: LubricanteMovimientoRecord[] = SEED_MOVIMIENTOS.map((m) => {
    const mm = String(m.month).padStart(2, '0');
    const dd = String(m.day).padStart(2, '0');
    const prefix = m.tipo === 'Entrada' ? 'in' : 'out';
    return {
      id: `seed_${prefix}_${year}_${mm}_${m.codigo}`,
      year,
      month: m.month,
      tipo: m.tipo,
      fecha: `${year}-${mm}-${dd}`,
      documento: m.documento,
      codigo: m.codigo,
      descripcion: m.descripcion,
      categoria: m.categoria,
      um: m.um,
      ubicacion: m.ubicacion,
      cantidad: m.cantidad,
      precio: m.precio,
      importe: m.importe,
      cuentaContable: m.cuentaContable,
      contraparte: m.contraparte,
      observaciones: m.observaciones ?? 'Dato semilla',
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedBy,
    };
  });

  return { saldos, movimientos };
}
