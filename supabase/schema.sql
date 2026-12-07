-- Esquema base sugerido para EAAAM en Supabase (PostgreSQL + RLS)
-- Ejecutar en el SQL Editor de tu proyecto Supabase si aún no tienes tablas creadas.

-- 1. Catálogos generales (Generales)
create table if not exists public.eaaam_combustibles (
  id text primary key,
  nombre text not null,
  precio_por_litro numeric(12, 4) not null default 0,
  fecha_vigencia date not null,
  estado text not null check (estado in ('Vigente', 'Inactivo')),
  observaciones text not null default '',
  historial_precios jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.eaaam_choferes (
  id text primary key,
  nombre_apellidos text not null,
  carne_identidad text not null default '',
  numero_licencia text not null default '',
  telefono text not null default '',
  observaciones text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.eaaam_vehiculos (
  id text primary key,
  matricula text not null,
  marca text not null default '',
  modelo text not null default '',
  tipo_vehiculo text not null default '',
  area text not null default '',
  chofer_id text references public.eaaam_choferes(id) on delete set null,
  capacidad_tanque numeric(12, 2) not null default 0,
  indice_consumo_km numeric(12, 4) not null default 0,
  indice_consumo_horas numeric(12, 4) not null default 0,
  estado text not null check (estado in ('Activo', 'Paralizado', 'En mantenimiento', 'En proceso de traslado o baja')),
  updated_at timestamptz not null default now()
);

create table if not exists public.eaaam_tarjetas_combustible (
  id text primary key,
  numero_tarjeta text not null,
  combustible_id text not null references public.eaaam_combustibles(id),
  vehiculo_id text references public.eaaam_vehiculos(id) on delete set null,
  estado text not null check (estado in ('Activa', 'Inactiva', 'Vencida', 'Reserva', 'Bloqueada')),
  fecha_vencimiento date not null,
  saldo_inicial numeric(14, 2) not null default 0,
  observaciones text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.eaaam_cuentas_fincimex (
  id text primary key,
  identificacion_cuenta text not null,
  combustible_id text not null references public.eaaam_combustibles(id),
  informacion_cuenta text not null default '',
  saldo_correspondiente numeric(14, 2) not null default 0,
  estado text not null check (estado in ('Activa', 'Inactiva', 'Suspendida')),
  observaciones text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.eaaam_servicios_electricos (
  id text primary key,
  municipio text not null default '',
  ruta text not null default '',
  folio text not null default '',
  tipo_consumidor text not null check (tipo_consumidor in ('MAYOR', 'MENOR')),
  nombre_servicio text not null,
  tarifa text not null check (tarifa in ('M1A', 'M1C', 'B1', 'B2')),
  demanda_contratada numeric(12, 2) not null default 0,
  numero_metro_activo text not null default '',
  observaciones text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.eaaam_actividades (
  id text primary key,
  codigo text not null,
  nombre text not null,
  descripcion text not null default '',
  estado text not null check (estado in ('Activa', 'Inactiva')),
  updated_at timestamptz not null default now()
);

-- 2. Control de Combustible
create table if not exists public.eaaam_movimientos_combustible (
  id text primary key,
  fecha date not null,
  created_at timestamptz not null default now(),
  tarjeta_id text not null references public.eaaam_tarjetas_combustible(id),
  vehiculo_id text references public.eaaam_vehiculos(id) on delete set null,
  chofer_id text references public.eaaam_choferes(id) on delete set null,
  combustible_id text not null references public.eaaam_combustibles(id),
  numero_comprobante text not null default '',
  tipo_operacion text not null check (tipo_operacion in ('Carga', 'Consumo')),
  litros numeric(12, 3) not null default 0,
  precio_aplicado numeric(12, 4) not null default 0,
  importe_cup numeric(14, 2) not null default 0,
  observaciones text not null default ''
);

create table if not exists public.eaaam_movimientos_fincimex (
  id text primary key,
  cuenta_id text not null references public.eaaam_cuentas_fincimex(id),
  fecha date not null,
  created_at timestamptz not null default now(),
  documento text not null default '',
  debito numeric(14, 2) not null default 0,
  credito numeric(14, 2) not null default 0,
  enganche_pos numeric(14, 2) not null default 0,
  devoluciones numeric(14, 2) not null default 0,
  otras_entradas numeric(14, 2) not null default 0,
  otras_salidas numeric(14, 2) not null default 0,
  observaciones text not null default ''
);

-- 3. Electricidad (Autolecturas)
create table if not exists public.eaaam_autolecturas_electricas (
  id text primary key,
  servicio_id text not null references public.eaaam_servicios_electricos(id) on delete cascade,
  fecha date not null,
  created_at timestamptz not null default now(),
  lectura_pico numeric(14, 3) not null default 0,
  lectura_dia numeric(14, 3) not null default 0,
  lectura_madrugada numeric(14, 3) not null default 0,
  lectura_reactivo numeric(14, 3) not null default 0,
  observaciones text not null default ''
);

-- 4. Distribuciones de Combustible y Grupo Electrógeno (estados estructurados por módulo)
create table if not exists public.eaaam_distribuciones_planes (
  id text primary key,
  codigo text not null,
  nombre text not null,
  year integer not null,
  month integer not null check (month between 1 and 12),
  combustible_id text not null references public.eaaam_combustibles(id),
  cantidad_planificada_litros numeric(14, 3) not null default 0,
  importe_planificado_cup numeric(14, 2) not null default 0,
  estado text not null,
  observaciones text not null default '',
  modification_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  created_by text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);

create table if not exists public.eaaam_distribuciones_asignaciones (
  id text primary key,
  plan_id text not null references public.eaaam_distribuciones_planes(id) on delete cascade,
  year integer not null,
  month integer not null check (month between 1 and 12),
  tarjeta_id text not null references public.eaaam_tarjetas_combustible(id),
  numero_tarjeta_snapshot text not null,
  vehiculo_id text references public.eaaam_vehiculos(id) on delete set null,
  chofer_id text references public.eaaam_choferes(id) on delete set null,
  combustible_id text not null references public.eaaam_combustibles(id),
  area text not null default '',
  cantidad_asignada_litros numeric(14, 3) not null default 0,
  importe_asignado_cup numeric(14, 2) not null default 0,
  estado text not null,
  observaciones text not null default '',
  created_at timestamptz not null default now(),
  created_by text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);

create table if not exists public.eaaam_distribuciones_diarias (
  id text primary key,
  codigo text not null,
  fecha date not null,
  year integer not null,
  month integer not null,
  codigo_entidad text not null default '',
  nombre_entidad text not null default '',
  aprobado_por text not null default '',
  observaciones text not null default '',
  estado text not null,
  created_at timestamptz not null default now(),
  created_by text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);

create table if not exists public.eaaam_distribuciones_detalles (
  id text primary key,
  distribution_id text not null references public.eaaam_distribuciones_diarias(id) on delete cascade,
  fecha date not null,
  tarjeta_id text not null references public.eaaam_tarjetas_combustible(id),
  numero_tarjeta_snapshot text not null,
  vehiculo_id text references public.eaaam_vehiculos(id) on delete set null,
  chofer_id text references public.eaaam_choferes(id) on delete set null,
  combustible_id text not null references public.eaaam_combustibles(id),
  plan_id text references public.eaaam_distribuciones_planes(id) on delete set null,
  assignment_id text references public.eaaam_distribuciones_asignaciones(id) on delete set null,
  source_movement_id text,
  numero_comprobante text not null default '',
  origen text not null,
  plan_litros numeric(14, 3) not null default 0,
  litros numeric(14, 3) not null default 0,
  precio_aplicado numeric(12, 4) not null default 0,
  importe_cup numeric(14, 2) not null default 0,
  observaciones text not null default '',
  created_at timestamptz not null default now(),
  created_by text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);

create table if not exists public.eaaam_otros_abastecimientos (
  id text primary key,
  fecha date not null,
  combustible_id text not null references public.eaaam_combustibles(id),
  procedimiento text not null,
  documento text not null default '',
  destino text not null default '',
  litros numeric(14, 3) not null default 0,
  precio_aplicado numeric(12, 4) not null default 0,
  importe_cup numeric(14, 2) not null default 0,
  observaciones text not null default '',
  created_at timestamptz not null default now(),
  created_by text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);

create table if not exists public.eaaam_gee_generadores (
  id text primary key,
  provincia text not null,
  municipio text not null,
  organismo text not null,
  empresa text not null,
  entidad_objetivo text not null,
  marca text not null,
  capacidad_kva numeric(12, 2) not null default 0,
  idgee text not null,
  estado text not null check (estado in ('Activo', 'En mantenimiento', 'Inactivo')),
  parameters jsonb not null default '{}'::jsonb,
  parameter_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  created_by text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);

create table if not exists public.eaaam_gee_operaciones (
  id text primary key,
  generator_id text not null references public.eaaam_gee_generadores(id) on delete cascade,
  fecha date not null,
  tipo_operacion text not null,
  hora_inicial text not null default '',
  hora_final text not null default '',
  horometro_inicial numeric(14, 3) not null default 0,
  horometro_final numeric(14, 3) not null default 0,
  combustible_abastecido numeric(14, 3) not null default 0,
  combustible_consumido numeric(14, 3) not null default 0,
  existencia_inicial_manual numeric(14, 3),
  coeficiente_energia_aplicado numeric(12, 4) not null default 0,
  observaciones text not null default '',
  firma_supervisor text not null default '',
  created_at timestamptz not null default now(),
  created_by text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);

create table if not exists public.eaaam_gee_une_mensual (
  id text primary key,
  generator_id text not null references public.eaaam_gee_generadores(id) on delete cascade,
  year integer not null,
  month integer not null check (month between 1 and 12),
  combustible_certificado_une numeric(14, 3) not null default 0,
  observaciones text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);

-- Habilitar Row Level Security (RLS) en todas las tablas (acceso solo para usuarios autenticados)
alter table public.eaaam_combustibles enable row level security;
alter table public.eaaam_choferes enable row level security;
alter table public.eaaam_vehiculos enable row level security;
alter table public.eaaam_tarjetas_combustible enable row level security;
alter table public.eaaam_cuentas_fincimex enable row level security;
alter table public.eaaam_servicios_electricos enable row level security;
alter table public.eaaam_actividades enable row level security;
alter table public.eaaam_movimientos_combustible enable row level security;
alter table public.eaaam_movimientos_fincimex enable row level security;
alter table public.eaaam_autolecturas_electricas enable row level security;
alter table public.eaaam_distribuciones_planes enable row level security;
alter table public.eaaam_distribuciones_asignaciones enable row level security;
alter table public.eaaam_distribuciones_diarias enable row level security;
alter table public.eaaam_distribuciones_detalles enable row level security;
alter table public.eaaam_otros_abastecimientos enable row level security;
alter table public.eaaam_gee_generadores enable row level security;
alter table public.eaaam_gee_operaciones enable row level security;
alter table public.eaaam_gee_une_mensual enable row level security;

create policy "authenticated_access_combustibles" on public.eaaam_combustibles for all to authenticated using (true) with check (true);
create policy "authenticated_access_choferes" on public.eaaam_choferes for all to authenticated using (true) with check (true);
create policy "authenticated_access_vehiculos" on public.eaaam_vehiculos for all to authenticated using (true) with check (true);
create policy "authenticated_access_tarjetas" on public.eaaam_tarjetas_combustible for all to authenticated using (true) with check (true);
create policy "authenticated_access_fincimex" on public.eaaam_cuentas_fincimex for all to authenticated using (true) with check (true);
create policy "authenticated_access_servicios" on public.eaaam_servicios_electricos for all to authenticated using (true) with check (true);
create policy "authenticated_access_actividades" on public.eaaam_actividades for all to authenticated using (true) with check (true);
create policy "authenticated_access_mov_comb" on public.eaaam_movimientos_combustible for all to authenticated using (true) with check (true);
create policy "authenticated_access_mov_finc" on public.eaaam_movimientos_fincimex for all to authenticated using (true) with check (true);
create policy "authenticated_access_autolecturas" on public.eaaam_autolecturas_electricas for all to authenticated using (true) with check (true);
create policy "authenticated_access_planes" on public.eaaam_distribuciones_planes for all to authenticated using (true) with check (true);
create policy "authenticated_access_asignaciones" on public.eaaam_distribuciones_asignaciones for all to authenticated using (true) with check (true);
create policy "authenticated_access_diarias" on public.eaaam_distribuciones_diarias for all to authenticated using (true) with check (true);
create policy "authenticated_access_detalles" on public.eaaam_distribuciones_detalles for all to authenticated using (true) with check (true);
create policy "authenticated_access_otros" on public.eaaam_otros_abastecimientos for all to authenticated using (true) with check (true);
create policy "authenticated_access_gee_gen" on public.eaaam_gee_generadores for all to authenticated using (true) with check (true);
create policy "authenticated_access_gee_op" on public.eaaam_gee_operaciones for all to authenticated using (true) with check (true);
create policy "authenticated_access_gee_une" on public.eaaam_gee_une_mensual for all to authenticated using (true) with check (true);
