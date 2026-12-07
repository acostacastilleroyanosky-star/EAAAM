-- ============================================================================
-- SEGURIDAD, ROLES DINÁMICOS Y PERMISOS GRANULARES POR MÓDULO (RBAC + RLS)
-- EAAAM - Empresa de Acueducto y Alcantarillado Aguas Mariel
-- ============================================================================

-- 1. CATÁLOGO DE ROLES DEL SISTEMA (EXTENSIBLE)
CREATE TABLE IF NOT EXISTS public.roles_sistema (
  codigo text NOT NULL,
  nombre text NOT NULL,
  descripcion text NOT NULL DEFAULT ''::text,
  nivel_base text NOT NULL
    CHECK (nivel_base = ANY (ARRAY['pendiente'::text, 'administrador'::text, 'operador'::text, 'consultor'::text])),
  permisos_por_defecto jsonb NOT NULL DEFAULT '{}'::jsonb,
  es_sistema boolean NOT NULL DEFAULT false,
  creado_en timestamp with time zone NOT NULL DEFAULT now(),
  actualizado_en timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT roles_sistema_pkey PRIMARY KEY (codigo)
);

INSERT INTO public.roles_sistema (codigo, nombre, descripcion, nivel_base, permisos_por_defecto, es_sistema)
VALUES
  (
    'pendiente',
    'Pendiente de autorización',
    'Cuenta recién registrada en espera de aprobación. Sin acceso a módulos ni datos.',
    'pendiente',
    '{}'::jsonb,
    true
  ),
  (
    'administrador',
    'Administrador',
    'Acceso total a todos los módulos, catálogos, operaciones, reportes y gestión de usuarios/roles.',
    'administrador',
    '{"dashboard":"escritura","generales":"escritura","control_combustible":"escritura","distribuciones":"escritura","electricidad":"escritura","grupo_electrogeno":"escritura","agua":"escritura","transporte":"escritura","reportes":"escritura","usuarios":"escritura"}'::jsonb,
    true
  ),
  (
    'consultor',
    'Consultor',
    'Solo lectura en los módulos autorizados para el usuario. No puede registrar, editar ni eliminar datos.',
    'consultor',
    '{"dashboard":"lectura","generales":"lectura","control_combustible":"lectura","distribuciones":"lectura","electricidad":"lectura","grupo_electrogeno":"lectura","reportes":"lectura"}'::jsonb,
    true
  ),
  (
    'operador',
    'Operador',
    'Registra datos y operaciones en los módulos asignados con escritura, y consulta en los de solo lectura.',
    'operador',
    '{"dashboard":"lectura","generales":"lectura","control_combustible":"escritura","distribuciones":"escritura","electricidad":"escritura","grupo_electrogeno":"escritura","reportes":"lectura"}'::jsonb,
    true
  )
ON CONFLICT (codigo) DO UPDATE
SET
  nombre = EXCLUDED.nombre,
  descripcion = EXCLUDED.descripcion,
  nivel_base = EXCLUDED.nivel_base,
  es_sistema = EXCLUDED.es_sistema;

-- 2. TABLA DE PERFILES DE USUARIO CON PERMISOS GRANULARES POR MÓDULO
CREATE TABLE IF NOT EXISTS public.perfiles_usuario (
  id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  nombre_completo text NOT NULL DEFAULT ''::text,
  rol text NOT NULL DEFAULT 'pendiente'::text REFERENCES public.roles_sistema(codigo) ON UPDATE CASCADE,
  estado text NOT NULL DEFAULT 'pendiente'::text
    CHECK (estado = ANY (ARRAY['pendiente'::text, 'activo'::text, 'bloqueado'::text])),
  permisos_modulos jsonb NOT NULL DEFAULT '{}'::jsonb,
  observaciones text NOT NULL DEFAULT ''::text,
  autorizado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  autorizado_en timestamp with time zone,
  creado_en timestamp with time zone NOT NULL DEFAULT now(),
  actualizado_en timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT perfiles_usuario_pkey PRIMARY KEY (id)
);

-- 3. FUNCIONES DE VALIDACIÓN DE ROL Y PERMISOS POR MÓDULO
CREATE OR REPLACE FUNCTION public.usuario_actual_es_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfiles_usuario p
    JOIN public.roles_sistema r ON r.codigo = p.rol
    WHERE p.id = auth.uid()
      AND p.estado = 'activo'
      AND r.nivel_base = 'administrador'
  );
$fn$;

CREATE OR REPLACE FUNCTION public.usuario_tiene_permiso_modulo(
  p_modulo text,
  p_requiere_escritura boolean DEFAULT false
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfiles_usuario p
    JOIN public.roles_sistema r ON r.codigo = p.rol
    WHERE p.id = auth.uid()
      AND p.estado = 'activo'
      AND r.nivel_base <> 'pendiente'
      AND (
        r.nivel_base = 'administrador'
        OR (
          NOT p_requiere_escritura
          AND COALESCE(
            NULLIF(p.permisos_modulos ->> p_modulo, ''),
            NULLIF(r.permisos_por_defecto ->> p_modulo, ''),
            'ninguno'
          ) IN ('lectura', 'escritura')
        )
        OR (
          p_requiere_escritura
          AND r.nivel_base <> 'consultor'
          AND COALESCE(
            NULLIF(p.permisos_modulos ->> p_modulo, ''),
            NULLIF(r.permisos_por_defecto ->> p_modulo, ''),
            'ninguno'
          ) = 'escritura'
        )
      )
  );
$fn$;

-- 4. PRIMER USUARIO AUTENTICADO = ADMINISTRADOR; POSTERIORES = EN ESPERA
CREATE OR REPLACE FUNCTION public.asegurar_perfil_usuario()
RETURNS public.perfiles_usuario
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil public.perfiles_usuario;
  v_email text;
  v_nombre text;
  v_es_primero boolean;
  v_permisos_admin jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuario no autenticado';
  END IF;

  PERFORM pg_advisory_xact_lock(9845123);

  SELECT * INTO v_perfil
  FROM public.perfiles_usuario
  WHERE id = v_uid;

  IF FOUND THEN
    RETURN v_perfil;
  END IF;

  SELECT
    COALESCE(u.email, ''),
    COALESCE(NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(u.email, ''), '@', 1))
  INTO v_email, v_nombre
  FROM auth.users u
  WHERE u.id = v_uid;

  SELECT NOT EXISTS (SELECT 1 FROM public.perfiles_usuario) INTO v_es_primero;

  SELECT permisos_por_defecto INTO v_permisos_admin
  FROM public.roles_sistema
  WHERE codigo = 'administrador';

  INSERT INTO public.perfiles_usuario (
    id, email, nombre_completo, rol, estado, permisos_modulos, autorizado_por, autorizado_en
  )
  VALUES (
    v_uid,
    COALESCE(v_email, ''),
    COALESCE(v_nombre, ''),
    CASE WHEN v_es_primero THEN 'administrador' ELSE 'pendiente' END,
    CASE WHEN v_es_primero THEN 'activo' ELSE 'pendiente' END,
    CASE WHEN v_es_primero THEN COALESCE(v_permisos_admin, '{}'::jsonb) ELSE '{}'::jsonb END,
    CASE WHEN v_es_primero THEN v_uid ELSE NULL END,
    CASE WHEN v_es_primero THEN now() ELSE NULL END
  )
  RETURNING * INTO v_perfil;

  RETURN v_perfil;
END;
$fn$;

REVOKE ALL ON FUNCTION public.asegurar_perfil_usuario() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.asegurar_perfil_usuario() TO authenticated;

-- 5. TRIGGER AL CREAR CUENTA EN SUPABASE AUTH
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $fn$
DECLARE
  v_es_primero boolean;
  v_nombre text;
  v_permisos_admin jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(9845123);

  SELECT NOT EXISTS (SELECT 1 FROM public.perfiles_usuario) INTO v_es_primero;
  v_nombre := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    split_part(COALESCE(NEW.email, ''), '@', 1)
  );

  SELECT permisos_por_defecto INTO v_permisos_admin
  FROM public.roles_sistema
  WHERE codigo = 'administrador';

  INSERT INTO public.perfiles_usuario (
    id, email, nombre_completo, rol, estado, permisos_modulos, autorizado_por, autorizado_en
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(v_nombre, ''),
    CASE WHEN v_es_primero THEN 'administrador' ELSE 'pendiente' END,
    CASE WHEN v_es_primero THEN 'activo' ELSE 'pendiente' END,
    CASE WHEN v_es_primero THEN COALESCE(v_permisos_admin, '{}'::jsonb) ELSE '{}'::jsonb END,
    CASE WHEN v_es_primero THEN NEW.id ELSE NULL END,
    CASE WHEN v_es_primero THEN now() ELSE NULL END
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- 6. FUNCIONES ADMINISTRATIVAS (ASIGNAR ROL/PERMISOS Y CREAR/EDITAR ROLES)
CREATE OR REPLACE FUNCTION public.admin_actualizar_perfil(
  p_user_id uuid,
  p_rol text,
  p_estado text,
  p_permisos_modulos jsonb DEFAULT NULL,
  p_observaciones text DEFAULT NULL
)
RETURNS public.perfiles_usuario
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_perfil public.perfiles_usuario;
  v_role public.roles_sistema;
  v_permisos jsonb;
BEGIN
  IF NOT public.usuario_actual_es_admin() THEN
    RAISE EXCEPTION 'Solo un administrador activo puede autorizar usuarios o asignar roles';
  END IF;

  SELECT * INTO v_role FROM public.roles_sistema WHERE codigo = p_rol;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El rol especificado no existe: %', p_rol;
  END IF;

  IF p_estado NOT IN ('pendiente', 'activo', 'bloqueado') THEN
    RAISE EXCEPTION 'Estado inválido: %', p_estado;
  END IF;

  IF p_user_id = auth.uid() AND (v_role.nivel_base <> 'administrador' OR p_estado <> 'activo') THEN
    RAISE EXCEPTION 'No puedes revocar ni bloquear tu propio acceso de administrador';
  END IF;

  v_permisos := COALESCE(p_permisos_modulos, v_role.permisos_por_defecto, '{}'::jsonb);

  UPDATE public.perfiles_usuario
  SET
    rol = p_rol,
    estado = p_estado,
    permisos_modulos = v_permisos,
    observaciones = COALESCE(p_observaciones, observaciones),
    autorizado_por = CASE
      WHEN p_estado = 'activo' AND v_role.nivel_base <> 'pendiente' THEN auth.uid()
      ELSE autorizado_por
    END,
    autorizado_en = CASE
      WHEN p_estado = 'activo' AND v_role.nivel_base <> 'pendiente' THEN COALESCE(autorizado_en, now())
      ELSE autorizado_en
    END,
    actualizado_en = now()
  WHERE id = p_user_id
  RETURNING * INTO v_perfil;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil de usuario no encontrado';
  END IF;

  RETURN v_perfil;
END;
$fn$;

REVOKE ALL ON FUNCTION public.admin_actualizar_perfil(uuid, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_actualizar_perfil(uuid, text, text, jsonb, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_guardar_rol(
  p_codigo text,
  p_nombre text,
  p_descripcion text,
  p_nivel_base text,
  p_permisos_por_defecto jsonb DEFAULT '{}'::jsonb
)
RETURNS public.roles_sistema
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_codigo text;
  v_rol public.roles_sistema;
BEGIN
  IF NOT public.usuario_actual_es_admin() THEN
    RAISE EXCEPTION 'Solo un administrador activo puede crear o modificar roles';
  END IF;

  v_codigo := lower(regexp_replace(btrim(p_codigo), '[^a-zA-Z0-9_]+', '_', 'g'));
  IF length(v_codigo) < 2 THEN
    RAISE EXCEPTION 'El código del rol debe tener al menos 2 caracteres válidos';
  END IF;

  IF length(btrim(p_nombre)) < 2 THEN
    RAISE EXCEPTION 'El nombre del rol es obligatorio';
  END IF;

  IF p_nivel_base NOT IN ('administrador', 'operador', 'consultor') THEN
    RAISE EXCEPTION 'Nivel base inválido: %', p_nivel_base;
  END IF;

  INSERT INTO public.roles_sistema (
    codigo, nombre, descripcion, nivel_base, permisos_por_defecto, es_sistema, actualizado_en
  )
  VALUES (
    v_codigo,
    btrim(p_nombre),
    COALESCE(btrim(p_descripcion), ''),
    p_nivel_base,
    COALESCE(p_permisos_por_defecto, '{}'::jsonb),
    false,
    now()
  )
  ON CONFLICT (codigo) DO UPDATE
  SET
    nombre = EXCLUDED.nombre,
    descripcion = EXCLUDED.descripcion,
    nivel_base = CASE
      WHEN public.roles_sistema.es_sistema THEN public.roles_sistema.nivel_base
      ELSE EXCLUDED.nivel_base
    END,
    permisos_por_defecto = EXCLUDED.permisos_por_defecto,
    actualizado_en = now()
  RETURNING * INTO v_rol;

  RETURN v_rol;
END;
$fn$;

REVOKE ALL ON FUNCTION public.admin_guardar_rol(text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_guardar_rol(text, text, text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_eliminar_rol(p_codigo text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_es_sistema boolean;
  v_en_uso boolean;
BEGIN
  IF NOT public.usuario_actual_es_admin() THEN
    RAISE EXCEPTION 'Solo un administrador activo puede eliminar roles';
  END IF;

  SELECT es_sistema INTO v_es_sistema FROM public.roles_sistema WHERE codigo = p_codigo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rol no encontrado';
  END IF;

  IF v_es_sistema THEN
    RAISE EXCEPTION 'No se pueden eliminar los roles base del sistema';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.perfiles_usuario WHERE rol = p_codigo) INTO v_en_uso;
  IF v_en_uso THEN
    RAISE EXCEPTION 'No se puede eliminar un rol asignado a usuarios activos o pendientes';
  END IF;

  DELETE FROM public.roles_sistema WHERE codigo = p_codigo;
END;
$fn$;

REVOKE ALL ON FUNCTION public.admin_eliminar_rol(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_eliminar_rol(text) TO authenticated;

-- 7. RLS SOBRE public.roles_sistema Y public.perfiles_usuario
ALTER TABLE public.roles_sistema ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "roles_select_autenticados" ON public.roles_sistema;
CREATE POLICY "roles_select_autenticados"
  ON public.roles_sistema FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "roles_write_solo_admin" ON public.roles_sistema;
CREATE POLICY "roles_write_solo_admin"
  ON public.roles_sistema FOR ALL TO authenticated
  USING (public.usuario_actual_es_admin())
  WITH CHECK (public.usuario_actual_es_admin());

ALTER TABLE public.perfiles_usuario ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "perfiles_select_propio_o_admin" ON public.perfiles_usuario;
CREATE POLICY "perfiles_select_propio_o_admin"
  ON public.perfiles_usuario FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.usuario_actual_es_admin());

DROP POLICY IF EXISTS "perfiles_update_solo_admin" ON public.perfiles_usuario;
CREATE POLICY "perfiles_update_solo_admin"
  ON public.perfiles_usuario FOR UPDATE TO authenticated
  USING (public.usuario_actual_es_admin())
  WITH CHECK (public.usuario_actual_es_admin());

DROP POLICY IF EXISTS "perfiles_delete_solo_admin" ON public.perfiles_usuario;
CREATE POLICY "perfiles_delete_solo_admin"
  ON public.perfiles_usuario FOR DELETE TO authenticated
  USING (public.usuario_actual_es_admin() AND id <> auth.uid());

-- 8. POLÍTICAS RLS GRANULARES POR MÓDULO EN LAS 21 TABLAS DEL SISTEMA
DROP POLICY IF EXISTS "authenticated_all_combustibles" ON public.combustibles;
DROP POLICY IF EXISTS "authenticated_all_historial_precios" ON public.historial_precios_combustible;
DROP POLICY IF EXISTS "authenticated_all_choferes" ON public.choferes;
DROP POLICY IF EXISTS "authenticated_all_vehiculos" ON public.vehiculos;
DROP POLICY IF EXISTS "authenticated_all_tarjetas" ON public.tarjetas_combustible;
DROP POLICY IF EXISTS "authenticated_all_cuentas_fincimex" ON public.cuentas_fincimex;
DROP POLICY IF EXISTS "authenticated_all_servicios_electricos" ON public.servicios_electricos;
DROP POLICY IF EXISTS "authenticated_all_actividades" ON public.actividades;
DROP POLICY IF EXISTS "authenticated_all_mov_comb" ON public.movimientos_combustible;
DROP POLICY IF EXISTS "authenticated_all_mov_finc" ON public.movimientos_fincimex;
DROP POLICY IF EXISTS "authenticated_all_autolecturas" ON public.autolecturas_electricas;
DROP POLICY IF EXISTS "authenticated_all_planes" ON public.distribuciones_planes;
DROP POLICY IF EXISTS "authenticated_all_asignaciones" ON public.distribuciones_asignaciones;
DROP POLICY IF EXISTS "authenticated_all_diarias" ON public.distribuciones_diarias;
DROP POLICY IF EXISTS "authenticated_all_detalles" ON public.distribuciones_detalles;
DROP POLICY IF EXISTS "authenticated_all_otros" ON public.otros_abastecimientos;
DROP POLICY IF EXISTS "authenticated_all_dist_cfg" ON public.distribuciones_configuracion;
DROP POLICY IF EXISTS "authenticated_all_gee_gen" ON public.gee_generadores;
DROP POLICY IF EXISTS "authenticated_all_gee_tipos" ON public.gee_tipos_operacion;
DROP POLICY IF EXISTS "authenticated_all_gee_op" ON public.gee_operaciones;
DROP POLICY IF EXISTS "authenticated_all_gee_une" ON public.gee_une_mensual;

CREATE OR REPLACE FUNCTION public._aplicar_rls_modulo(p_tabla text, p_modulo text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', p_tabla);

  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'rbac_select_' || p_tabla, p_tabla);
  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'rbac_write_' || p_tabla, p_tabla);
  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'rbac_insert_' || p_tabla, p_tabla);
  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'rbac_update_' || p_tabla, p_tabla);
  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'rbac_delete_' || p_tabla, p_tabla);

  EXECUTE format(
    'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.usuario_tiene_permiso_modulo(%L, false));',
    'rbac_select_' || p_tabla, p_tabla, p_modulo
  );
  EXECUTE format(
    'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.usuario_tiene_permiso_modulo(%L, true));',
    'rbac_insert_' || p_tabla, p_tabla, p_modulo
  );
  EXECUTE format(
    'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.usuario_tiene_permiso_modulo(%L, true)) WITH CHECK (public.usuario_tiene_permiso_modulo(%L, true));',
    'rbac_update_' || p_tabla, p_tabla, p_modulo, p_modulo
  );
  EXECUTE format(
    'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.usuario_tiene_permiso_modulo(%L, true));',
    'rbac_delete_' || p_tabla, p_tabla, p_modulo
  );
END;
$fn$;

SELECT public._aplicar_rls_modulo('combustibles', 'generales');
SELECT public._aplicar_rls_modulo('historial_precios_combustible', 'generales');
SELECT public._aplicar_rls_modulo('choferes', 'generales');
SELECT public._aplicar_rls_modulo('vehiculos', 'generales');
SELECT public._aplicar_rls_modulo('tarjetas_combustible', 'generales');
SELECT public._aplicar_rls_modulo('cuentas_fincimex', 'generales');
SELECT public._aplicar_rls_modulo('servicios_electricos', 'generales');
SELECT public._aplicar_rls_modulo('actividades', 'generales');
SELECT public._aplicar_rls_modulo('movimientos_combustible', 'control_combustible');
SELECT public._aplicar_rls_modulo('movimientos_fincimex', 'control_combustible');
SELECT public._aplicar_rls_modulo('distribuciones_planes', 'distribuciones');
SELECT public._aplicar_rls_modulo('distribuciones_asignaciones', 'distribuciones');
SELECT public._aplicar_rls_modulo('distribuciones_diarias', 'distribuciones');
SELECT public._aplicar_rls_modulo('distribuciones_detalles', 'distribuciones');
SELECT public._aplicar_rls_modulo('otros_abastecimientos', 'distribuciones');
SELECT public._aplicar_rls_modulo('distribuciones_configuracion', 'distribuciones');
SELECT public._aplicar_rls_modulo('autolecturas_electricas', 'electricidad');
SELECT public._aplicar_rls_modulo('gee_generadores', 'grupo_electrogeno');
SELECT public._aplicar_rls_modulo('gee_tipos_operacion', 'grupo_electrogeno');
SELECT public._aplicar_rls_modulo('gee_operaciones', 'grupo_electrogeno');
SELECT public._aplicar_rls_modulo('gee_une_mensual', 'grupo_electrogeno');

DROP FUNCTION IF EXISTS public._aplicar_rls_modulo(text, text);

-- 9. VERIFICACIÓN FINAL
SELECT
  t.tablename AS tabla,
  t.rowsecurity AS rls_activo,
  count(p.policyname) AS politicas_activas
FROM pg_tables t
LEFT JOIN pg_policies p
  ON p.schemaname = t.schemaname
 AND p.tablename = t.tablename
WHERE t.schemaname = 'public'
GROUP BY t.tablename, t.rowsecurity
ORDER BY t.tablename;
