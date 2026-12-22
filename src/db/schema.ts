import { pgTable, text, timestamp, real, boolean, jsonb } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull(),
  username: text('username'),
  authMethod: text('auth_method'),
  nombreCompleto: text('nombre_completo').notNull(),
  rol: text('rol').notNull().default('pendiente'),
  estado: text('estado').notNull().default('pendiente'),
  permisosModulos: jsonb('permisos_modulos').notNull().default({}),
  observaciones: text('observaciones').notNull().default(''),
  autorizadoPor: text('autorizado_por'),
  autorizadoEn: text('autorizado_en'),
  debeCambiarPassword: boolean('debe_cambiar_password').notNull().default(false),
  creadoEn: timestamp('creado_en', { mode: 'string' }).defaultNow(),
  actualizadoEn: timestamp('actualizado_en', { mode: 'string' }).defaultNow(),
});

export const rolesSistema = pgTable('roles_sistema', {
  codigo: text('codigo').primaryKey(),
  nombre: text('nombre').notNull(),
  descripcion: text('descripcion').notNull().default(''),
  nivelBase: text('nivel_base').notNull().default('pendiente'),
  permisosPorDefecto: jsonb('permisos_por_defecto').notNull().default({}),
  esSistema: boolean('es_sistema').notNull().default(false),
  creadoEn: timestamp('creado_en', { mode: 'string' }).defaultNow(),
  actualizadoEn: timestamp('actualizado_en', { mode: 'string' }).defaultNow(),
});

export const combustibles = pgTable('combustibles', {
  id: text('id').primaryKey(),
  nombre: text('nombre').notNull(),
  precioPorLitro: real('precio_por_litro').notNull(),
  fechaVigencia: text('fecha_vigencia').notNull(),
  estado: text('estado').notNull().default('Vigente'),
  observaciones: text('observaciones').notNull().default(''),
});

export const choferes = pgTable('choferes', {
  id: text('id').primaryKey(),
  nombreApellidos: text('nombre_apellidos').notNull(),
  carneIdentidad: text('carne_identidad').notNull().default(''),
  numeroLicencia: text('numero_licencia').notNull().default(''),
  telefono: text('telefono').notNull().default(''),
  observaciones: text('observaciones').notNull().default(''),
});

export const vehiculos = pgTable('vehiculos', {
  id: text('id').primaryKey(),
  matricula: text('matricula').notNull(),
  marca: text('marca').notNull().default(''),
  modelo: text('modelo').notNull().default(''),
  tipoVehiculo: text('tipo_vehiculo').notNull().default('Lijero'),
  area: text('area').notNull().default(''),
  choferId: text('chofer_id'),
  capacidadTanque: real('capacidad_tanque').notNull().default(0),
  indiceConsumoKm: real('indice_consumo_km'),
  indiceConsumoHoras: real('indice_consumo_horas'),
  estado: text('estado').notNull().default('Activo'),
});

export const tarjetasCombustible = pgTable('tarjetas_combustible', {
  id: text('id').primaryKey(),
  numeroTarjeta: text('numero_tarjeta').notNull(),
  combustibleId: text('combustible_id').notNull(),
  vehiculoId: text('vehiculo_id'),
  estado: text('estado').notNull().default('Activa'),
  fechaVencimiento: text('fecha_vencimiento').notNull().default(''),
  saldoInicial: real('saldo_inicial').notNull().default(0),
  observaciones: text('observaciones').notNull().default(''),
});

export const cuentasFincimex = pgTable('cuentas_fincimex', {
  id: text('id').primaryKey(),
  identificacionCuenta: text('identificacion_cuenta').notNull(),
  combustibleId: text('combustible_id').notNull(),
  informacionCuenta: text('informacion_cuenta').notNull().default(''),
  saldoCorrespondiente: real('saldo_correspondiente').notNull().default(0),
  estado: text('estado').notNull().default('Activa'),
  observaciones: text('observaciones').notNull().default(''),
});

export const serviciosElectricos = pgTable('servicios_electricos', {
  id: text('id').primaryKey(),
  municipio: text('municipio').notNull(),
  ruta: text('ruta').notNull(),
  folio: text('folio').notNull(),
  codigoCliente: text('codigo_cliente').notNull().default(''),
  tipoConsumidor: text('tipo_consumidor').notNull().default('MAYOR'),
  nombreServicio: text('nombre_servicios').notNull(),
  tarifa: text('tarifa').notNull().default('M1A'),
  demandaContratada: real('demanda_contratada').notNull().default(0),
  numeroMetroActivo: text('numero_metro_activo').notNull().default(''),
  actividad: text('actividad').notNull().default(''),
  observaciones: text('observaciones').notNull().default(''),
});

export const actividades = pgTable('actividades', {
  id: text('id').primaryKey(),
  codigo: text('codigo').notNull().default(''),
  nombre: text('nombre').notNull(),
  descripcion: text('descripcion').notNull().default(''),
  estado: text('estado').notNull().default('Activa'),
});

export const areas = pgTable('areas', {
  id: text('id').primaryKey(),
  codigo: text('codigo').notNull().default(''),
  nombre: text('nombre').notNull(),
  descripcion: text('descripcion').notNull().default(''),
  estado: text('estado').notNull().default('Activa'),
});

export const movimientosCombustible = pgTable('movimientos_combustible', {
  id: text('id').primaryKey(),
  fecha: text('fecha').notNull(),
  createdAt: text('created_at').notNull(),
  tarjetaId: text('tarjeta_id').notNull(),
  vehiculoId: text('vehiculo_id'),
  choferId: text('chofer_id'),
  combustibleId: text('combustible_id').notNull(),
  numeroComprobante: text('numero_comprobante').notNull(),
  tipoOperacion: text('tipo_operacion').notNull(),
  litros: real('litros').notNull(),
  precioAplicado: real('precio_aplicado').notNull(),
  importeCup: real('importe_cup').notNull(),
  observaciones: text('observaciones').notNull().default(''),
});

export const movimientosFincimex = pgTable('movimientos_fincimex', {
  id: text('id').primaryKey(),
  cuentaId: text('cuenta_id').notNull(),
  fecha: text('fecha').notNull(),
  createdAt: text('created_at').notNull(),
  documento: text('documento').notNull(),
  debito: real('debito').notNull().default(0),
  credito: real('credito').notNull().default(0),
  enganchePos: real('enganche_pos').notNull().default(0),
  devoluciones: real('devoluciones').notNull().default(0),
  otrasEntradas: real('otras_entradas').notNull().default(0),
  otrasSalidas: real('otras_salidas').notNull().default(0),
  observaciones: text('observaciones').notNull().default(''),
});

export const autolecturasElectricas = pgTable('autolecturas_electricas', {
  id: text('id').primaryKey(),
  servicioId: text('servicio_id').notNull(),
  fecha: text('fecha').notNull(),
  createdAt: text('created_at').notNull(),
  lecturaPico: real('lectura_pico').notNull().default(0),
  lecturaDia: real('lectura_dia').notNull().default(0),
  lecturaMadrugada: real('lectura_madrugada').notNull().default(0),
  lecturaReactivo: real('lectura_reactivo').notNull().default(0),
  observaciones: text('observaciones').notNull().default(''),
});

export const electricidadPlanesMensuales = pgTable('electricidad_planes_mensuales', {
  id: text('id').primaryKey(),
  year: text('year').notNull(),
  month: text('month').notNull(),
  planMensualAsignado: real('plan_mensual_asignado').notNull().default(0),
  organismo: text('organismo').notNull().default(''),
  observaciones: text('observaciones').notNull().default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const electricidadPlanesServicios = pgTable('electricidad_planes_servicios', {
  id: text('id').primaryKey(),
  planMensualId: text('plan_mensual_id').notNull(),
  servicioId: text('servicio_id').notNull(),
  year: text('year').notNull(),
  month: text('month').notNull(),
  planDia: real('plan_dia').notNull().default(0),
  planPico: real('plan_pico').notNull().default(0),
  planTotal: real('plan_total').notNull().default(0),
  observaciones: text('observaciones').notNull().default(''),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const distribucionesPlanes = pgTable('distribuciones_planes', {
  id: text('id').primaryKey(),
  codigo: text('codigo').notNull(),
  nombre: text('nombre').notNull(),
  year: text('year').notNull(),
  month: text('month').notNull(),
  combustibleId: text('combustible_id').notNull(),
  cantidadPlanificadaLitros: real('cantidad_planificada_litros').notNull().default(0),
  importePlanificadoCup: real('importe_planificado_cup').notNull().default(0),
  estado: text('estado').notNull().default('Activo'),
  observaciones: text('observaciones').notNull().default(''),
  modificationHistory: jsonb('modification_history').default([]),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const distribucionesAsignaciones = pgTable('distribuciones_asignaciones', {
  id: text('id').primaryKey(),
  planId: text('plan_id').notNull(),
  year: text('year').notNull(),
  month: text('month').notNull(),
  tarjetaId: text('tarjeta_id').notNull(),
  numeroTarjetaSnapshot: text('numero_tarjeta_snapshot').notNull().default(''),
  vehiculoId: text('vehiculo_id'),
  choferId: text('chofer_id'),
  combustibleId: text('combustible_id').notNull(),
  area: text('area').notNull().default(''),
  cantidadAsignadaLitros: real('cantidad_asignada_litros').notNull().default(0),
  importeAsignadoCup: real('importe_asignado_cup').notNull().default(0),
  estado: text('estado').notNull().default('Activa'),
  observaciones: text('observaciones').notNull().default(''),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const distribucionesDiarias = pgTable('distribuciones_diarias', {
  id: text('id').primaryKey(),
  codigo: text('codigo').notNull(),
  fecha: text('fecha').notNull(),
  year: text('year').notNull(),
  month: text('month').notNull(),
  codigoEntidad: text('codigo_entidad').notNull().default(''),
  nombreEntidad: text('nombre_entidad').notNull().default(''),
  aprobadoPor: text('aprobado_por').notNull().default(''),
  observaciones: text('observaciones').notNull().default(''),
  estado: text('estado').notNull().default('Borrador'),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const distribucionesDetalles = pgTable('distribuciones_detalles', {
  id: text('id').primaryKey(),
  distributionId: text('distribution_id').notNull(),
  fecha: text('fecha').notNull(),
  tarjetaId: text('tarjeta_id').notNull(),
  numeroTarjetaSnapshot: text('numero_tarjeta_snapshot').notNull().default(''),
  vehiculoId: text('vehiculo_id'),
  choferId: text('chofer_id'),
  combustibleId: text('combustible_id').notNull(),
  planId: text('plan_id').notNull(),
  assignmentId: text('assignment_id'),
  sourceMovementId: text('source_movement_id'),
  numeroComprobante: text('numero_comprobante').notNull().default(''),
  origen: text('origen').notNull().default(''),
  planLitros: real('plan_litros').notNull().default(0),
  litros: real('litros').notNull().default(0),
  precioAplicado: real('precio_aplicado').notNull().default(0),
  importeCup: real('importe_cup').notNull().default(0),
  observaciones: text('observaciones').notNull().default(''),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const otrosAbastecimientos = pgTable('otros_abastecimientos', {
  id: text('id').primaryKey(),
  fecha: text('fecha').notNull(),
  combustibleId: text('combustible_id').notNull(),
  procedimiento: text('procedimiento').notNull(),
  documento: text('documento').notNull().default(''),
  destino: text('destino').notNull().default(''),
  litros: real('litros').notNull().default(0),
  precioAplicado: real('precio_aplicado').notNull().default(0),
  importeCup: real('importe_cup').notNull().default(0),
  observaciones: text('observaciones').notNull().default(''),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const distribucionesConfiguracion = pgTable('distribuciones_configuracion', {
  id: text('id').primaryKey(),
  codigoEntidad: text('codigo_entidad').notNull().default(''),
  nombreEntidad: text('nombre_entidad').notNull().default(''),
  aprobadoPorDefault: text('aprobado_por_default').notNull().default(''),
  excluirTarjetasReservaEnDiaria: boolean('excluir_tarjetas_reserva_en_diaria').notNull().default(false),
  excluirSinVehiculoOperativoEnDiaria: boolean('excluir_sin_vehiculo_operativo_en_diaria').notNull().default(false),
  fuelSlotMappings: jsonb('fuel_slot_mappings').default({}),
  procedimientosAbastecimiento: jsonb('procedimientos_abastecimiento').default([]),
  updatedAt: text('updated_at'),
});

export const geeGeneradores = pgTable('gee_generadores', {
  id: text('id').primaryKey(),
  provincia: text('provincia').notNull().default(''),
  municipio: text('municipio').notNull().default(''),
  organismo: text('organismo').notNull().default(''),
  empresa: text('empresa').notNull().default(''),
  entidadObjetivo: text('entidad_objetivo').notNull().default(''),
  marca: text('marca').notNull().default(''),
  capacidadKva: real('capacidad_kva').notNull().default(0),
  idgee: text('idgee').notNull(),
  estado: text('estado').notNull().default('Activo'),
  parameters: jsonb('parameters').default({}),
  parameterHistory: jsonb('parameter_history').default([]),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const geeTiposOperacion = pgTable('gee_tipos_operacion', {
  codigo: text('codigo').primaryKey(),
  descripcion: text('descripcion').notNull(),
  protectedCode: boolean('protected_code').notNull().default(false),
});

export const geeOperaciones = pgTable('gee_operaciones', {
  id: text('id').primaryKey(),
  generatorId: text('generator_id').notNull(),
  fecha: text('fecha').notNull(),
  tipoOperacion: text('tipo_operacion').notNull(),
  horaInicial: text('hora_inicial'),
  horaFinal: text('hora_final'),
  horometroInicial: real('horometro_inicial'),
  horometroFinal: real('horometro_final'),
  combustibleAbastecido: real('combustible_abastecido').notNull().default(0),
  combustibleConsumido: real('combustible_consumido').notNull().default(0),
  existenciaInicialManual: real('existencia_inicial_manual'),
  coeficienteEnergiaAplicado: real('coeficiente_energia_aplicado'),
  observaciones: text('observaciones').notNull().default(''),
  firmaSupervisor: text('firma_supervisor').notNull().default(''),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const geeUneMensual = pgTable('gee_une_mensual', {
  id: text('id').primaryKey(),
  generatorId: text('generator_id').notNull(),
  year: text('year').notNull(),
  month: text('month').notNull(),
  combustibleCertificadoUne: real('combustible_certificado_une').notNull().default(0),
  observaciones: text('observaciones').notNull().default(''),
  updatedAt: text('updated_at'),
  updatedBy: text('updated_by'),
});

export const presenciaUsuarios = pgTable('presencia_usuarios', {
  id: text('id').primaryKey(),
  displayName: text('display_name').notNull(),
  roleLabel: text('role_label').notNull().default(''),
  moduleId: text('module_id').notNull(),
  submoduleId: text('submodule_id'),
  canWrite: boolean('can_write').notNull().default(false),
  active: boolean('active').notNull().default(true),
  enteredMenuAt: text('entered_menu_at').notNull(),
  lastSeenAt: text('last_seen_at').notNull(),
});
