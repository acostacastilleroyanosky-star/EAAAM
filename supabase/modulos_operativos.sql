-- Script SQL para crear las tablas de los módulos operativos en Supabase
-- Compatible con las 8 tablas existentes de Generales (combustibles, historial_precios_combustible,
-- choferes, vehiculos, tarjetas_combustible, cuentas_fincimex, servicios_electricos, actividades).
-- Ejecutar una vez en el SQL Editor de tu proyecto Supabase.

-- ============================================================================
-- 1. CONTROL DE COMBUSTIBLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.movimientos_combustible (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  fecha date NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  tarjeta_id text NOT NULL REFERENCES public.tarjetas_combustible(id),
  vehiculo_id text REFERENCES public.vehiculos(id) ON DELETE SET NULL,
  chofer_id text REFERENCES public.choferes(id) ON DELETE SET NULL,
  combustible_id text NOT NULL REFERENCES public.combustibles(id),
  numero_comprobante text NOT NULL DEFAULT ''::text,
  tipo_operacion text NOT NULL CHECK (tipo_operacion = ANY (ARRAY['Carga'::text, 'Consumo'::text])),
  litros numeric NOT NULL CHECK (litros > 0::numeric),
  precio_aplicado numeric NOT NULL CHECK (precio_aplicado > 0::numeric),
  importe_cup numeric NOT NULL CHECK (importe_cup >= 0::numeric),
  observaciones text NOT NULL DEFAULT ''::text,
  CONSTRAINT movimientos_combustible_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.movimientos_fincimex (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  cuenta_id text NOT NULL REFERENCES public.cuentas_fincimex(id),
  fecha date NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  documento text NOT NULL DEFAULT ''::text,
  debito numeric NOT NULL DEFAULT 0 CHECK (debito >= 0::numeric),
  credito numeric NOT NULL DEFAULT 0 CHECK (credito >= 0::numeric),
  enganche_pos numeric NOT NULL DEFAULT 0 CHECK (enganche_pos >= 0::numeric),
  devoluciones numeric NOT NULL DEFAULT 0 CHECK (devoluciones >= 0::numeric),
  otras_entradas numeric NOT NULL DEFAULT 0 CHECK (otras_entradas >= 0::numeric),
  otras_salidas numeric NOT NULL DEFAULT 0 CHECK (otras_salidas >= 0::numeric),
  observaciones text NOT NULL DEFAULT ''::text,
  CONSTRAINT movimientos_fincimex_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 2. ELECTRICIDAD (AUTOLECTURAS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.autolecturas_electricas (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  servicio_id text NOT NULL REFERENCES public.servicios_electricos(id) ON DELETE CASCADE,
  fecha date NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  lectura_pico numeric NOT NULL DEFAULT 0 CHECK (lectura_pico >= 0::numeric),
  lectura_dia numeric NOT NULL DEFAULT 0 CHECK (lectura_dia >= 0::numeric),
  lectura_madrugada numeric NOT NULL DEFAULT 0 CHECK (lectura_madrugada >= 0::numeric),
  lectura_reactivo numeric NOT NULL DEFAULT 0 CHECK (lectura_reactivo >= 0::numeric),
  observaciones text NOT NULL DEFAULT ''::text,
  CONSTRAINT autolecturas_electricas_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 3. DISTRIBUCIONES DE COMBUSTIBLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.distribuciones_planes (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  codigo text NOT NULL,
  nombre text NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL CHECK (month >= 1 AND month <= 12),
  combustible_id text NOT NULL REFERENCES public.combustibles(id),
  cantidad_planificada_litros numeric NOT NULL DEFAULT 0 CHECK (cantidad_planificada_litros >= 0::numeric),
  importe_planificado_cup numeric NOT NULL DEFAULT 0 CHECK (importe_planificado_cup >= 0::numeric),
  estado text NOT NULL,
  observaciones text NOT NULL DEFAULT ''::text,
  modification_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT ''::text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''::text,
  CONSTRAINT distribuciones_planes_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.distribuciones_asignaciones (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  plan_id text NOT NULL REFERENCES public.distribuciones_planes(id) ON DELETE CASCADE,
  year integer NOT NULL,
  month integer NOT NULL CHECK (month >= 1 AND month <= 12),
  tarjeta_id text NOT NULL REFERENCES public.tarjetas_combustible(id),
  numero_tarjeta_snapshot text NOT NULL,
  vehiculo_id text REFERENCES public.vehiculos(id) ON DELETE SET NULL,
  chofer_id text REFERENCES public.choferes(id) ON DELETE SET NULL,
  combustible_id text NOT NULL REFERENCES public.combustibles(id),
  area text NOT NULL DEFAULT ''::text,
  cantidad_asignada_litros numeric NOT NULL DEFAULT 0 CHECK (cantidad_asignada_litros >= 0::numeric),
  importe_asignado_cup numeric NOT NULL DEFAULT 0 CHECK (importe_asignado_cup >= 0::numeric),
  estado text NOT NULL,
  observaciones text NOT NULL DEFAULT ''::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT ''::text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''::text,
  CONSTRAINT distribuciones_asignaciones_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.distribuciones_diarias (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  codigo text NOT NULL,
  fecha date NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL CHECK (month >= 1 AND month <= 12),
  codigo_entidad text NOT NULL DEFAULT ''::text,
  nombre_entidad text NOT NULL DEFAULT ''::text,
  aprobado_por text NOT NULL DEFAULT ''::text,
  observaciones text NOT NULL DEFAULT ''::text,
  estado text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT ''::text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''::text,
  CONSTRAINT distribuciones_diarias_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.distribuciones_detalles (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  distribution_id text NOT NULL REFERENCES public.distribuciones_diarias(id) ON DELETE CASCADE,
  fecha date NOT NULL,
  tarjeta_id text NOT NULL REFERENCES public.tarjetas_combustible(id),
  numero_tarjeta_snapshot text NOT NULL,
  vehiculo_id text REFERENCES public.vehiculos(id) ON DELETE SET NULL,
  chofer_id text REFERENCES public.choferes(id) ON DELETE SET NULL,
  combustible_id text NOT NULL REFERENCES public.combustibles(id),
  plan_id text REFERENCES public.distribuciones_planes(id) ON DELETE SET NULL,
  assignment_id text REFERENCES public.distribuciones_asignaciones(id) ON DELETE SET NULL,
  source_movement_id text,
  numero_comprobante text NOT NULL DEFAULT ''::text,
  origen text NOT NULL,
  plan_litros numeric NOT NULL DEFAULT 0,
  litros numeric NOT NULL DEFAULT 0,
  precio_aplicado numeric NOT NULL DEFAULT 0,
  importe_cup numeric NOT NULL DEFAULT 0,
  observaciones text NOT NULL DEFAULT ''::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT ''::text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''::text,
  CONSTRAINT distribuciones_detalles_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.otros_abastecimientos (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  fecha date NOT NULL,
  combustible_id text NOT NULL REFERENCES public.combustibles(id),
  procedimiento text NOT NULL,
  documento text NOT NULL DEFAULT ''::text,
  destino text NOT NULL DEFAULT ''::text,
  litros numeric NOT NULL DEFAULT 0 CHECK (litros > 0::numeric),
  precio_aplicado numeric NOT NULL DEFAULT 0,
  importe_cup numeric NOT NULL DEFAULT 0,
  observaciones text NOT NULL DEFAULT ''::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT ''::text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''::text,
  CONSTRAINT otros_abastecimientos_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.distribuciones_configuracion (
  id text NOT NULL DEFAULT 'default'::text,
  codigo_entidad text NOT NULL DEFAULT '113-0-14518'::text,
  nombre_entidad text NOT NULL DEFAULT 'EAA Aguas Mariel'::text,
  aprobado_por_default text NOT NULL DEFAULT 'Director General'::text,
  excluir_tarjetas_reserva_en_diaria boolean NOT NULL DEFAULT true,
  excluir_sin_vehiculo_operativo_en_diaria boolean NOT NULL DEFAULT true,
  fuel_slot_mappings jsonb NOT NULL DEFAULT '{}'::jsonb,
  procedimientos_abastecimiento jsonb NOT NULL DEFAULT '["Entrega directa","Cupón / Bono","Cisterna / Tanque estacionario","Otro abastecimiento"]'::jsonb,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT distribuciones_configuracion_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 4. GRUPO ELECTRÓGENO (GEE)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.gee_generadores (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  provincia text NOT NULL,
  municipio text NOT NULL,
  organismo text NOT NULL,
  empresa text NOT NULL,
  entidad_objetivo text NOT NULL,
  marca text NOT NULL,
  capacidad_kva numeric NOT NULL DEFAULT 0,
  idgee text NOT NULL,
  estado text NOT NULL CHECK (estado = ANY (ARRAY['Activo'::text, 'En mantenimiento'::text, 'Inactivo'::text])),
  parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
  parameter_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT ''::text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''::text,
  CONSTRAINT gee_generadores_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.gee_tipos_operacion (
  codigo text NOT NULL,
  descripcion text NOT NULL DEFAULT ''::text,
  protected_code boolean NOT NULL DEFAULT false,
  CONSTRAINT gee_tipos_operacion_pkey PRIMARY KEY (codigo)
);

CREATE TABLE IF NOT EXISTS public.gee_operaciones (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  generator_id text NOT NULL REFERENCES public.gee_generadores(id) ON DELETE CASCADE,
  fecha date NOT NULL,
  tipo_operacion text NOT NULL,
  hora_inicial text NOT NULL DEFAULT ''::text,
  hora_final text NOT NULL DEFAULT ''::text,
  horometro_inicial numeric NOT NULL DEFAULT 0,
  horometro_final numeric NOT NULL DEFAULT 0,
  combustible_abastecido numeric NOT NULL DEFAULT 0,
  combustible_consumido numeric NOT NULL DEFAULT 0,
  existencia_inicial_manual numeric,
  coeficiente_energia_aplicado numeric NOT NULL DEFAULT 0,
  observaciones text NOT NULL DEFAULT ''::text,
  firma_supervisor text NOT NULL DEFAULT ''::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT ''::text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''::text,
  CONSTRAINT gee_operaciones_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.gee_une_mensual (
  id text NOT NULL DEFAULT (gen_random_uuid())::text,
  generator_id text NOT NULL REFERENCES public.gee_generadores(id) ON DELETE CASCADE,
  year integer NOT NULL,
  month integer NOT NULL CHECK (month >= 1 AND month <= 12),
  combustible_certificado_une numeric NOT NULL DEFAULT 0,
  observaciones text NOT NULL DEFAULT ''::text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''::text,
  CONSTRAINT gee_une_mensual_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 5. SEGURIDAD ROW LEVEL SECURITY (RLS) PARA USUARIOS AUTENTICADOS
-- ============================================================================

ALTER TABLE public.movimientos_combustible ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movimientos_fincimex ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.autolecturas_electricas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distribuciones_planes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distribuciones_asignaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distribuciones_diarias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distribuciones_detalles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otros_abastecimientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distribuciones_configuracion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gee_generadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gee_tipos_operacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gee_operaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gee_une_mensual ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_all_mov_comb" ON public.movimientos_combustible;
CREATE POLICY "authenticated_all_mov_comb" ON public.movimientos_combustible FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_mov_finc" ON public.movimientos_fincimex;
CREATE POLICY "authenticated_all_mov_finc" ON public.movimientos_fincimex FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_autolecturas" ON public.autolecturas_electricas;
CREATE POLICY "authenticated_all_autolecturas" ON public.autolecturas_electricas FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_planes" ON public.distribuciones_planes;
CREATE POLICY "authenticated_all_planes" ON public.distribuciones_planes FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_asignaciones" ON public.distribuciones_asignaciones;
CREATE POLICY "authenticated_all_asignaciones" ON public.distribuciones_asignaciones FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_diarias" ON public.distribuciones_diarias;
CREATE POLICY "authenticated_all_diarias" ON public.distribuciones_diarias FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_detalles" ON public.distribuciones_detalles;
CREATE POLICY "authenticated_all_detalles" ON public.distribuciones_detalles FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_otros" ON public.otros_abastecimientos;
CREATE POLICY "authenticated_all_otros" ON public.otros_abastecimientos FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_dist_cfg" ON public.distribuciones_configuracion;
CREATE POLICY "authenticated_all_dist_cfg" ON public.distribuciones_configuracion FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_gee_gen" ON public.gee_generadores;
CREATE POLICY "authenticated_all_gee_gen" ON public.gee_generadores FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_gee_tipos" ON public.gee_tipos_operacion;
CREATE POLICY "authenticated_all_gee_tipos" ON public.gee_tipos_operacion FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_gee_op" ON public.gee_operaciones;
CREATE POLICY "authenticated_all_gee_op" ON public.gee_operaciones FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_gee_une" ON public.gee_une_mensual;
CREATE POLICY "authenticated_all_gee_une" ON public.gee_une_mensual FOR ALL TO authenticated USING (true) WITH CHECK (true);
