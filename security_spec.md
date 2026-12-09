# Especificación de Seguridad Firestore · EAAAM

## 1. Invariantes de Datos y Acceso (RBAC + Zero-Trust)
1. **Aislamiento de PII (`perfiles_usuario`)**: Ningún usuario no-administrador puede listar ni leer perfiles de otros usuarios (`get` limitado a `isOwner(userId) || isAdmin()`, `list` exclusivo de `isAdmin()`).
2. **Primer Administrador Atómico y Bloqueo de Auto-Escalación**: Un usuario nuevo autenticado con correo verificado solo puede crear su propio perfil con `rol == 'administrador'` y `estado == 'activo'` si:
   - Es el administrador raíz verificado (`yanoskyacosta@gmail.com` con `email_verified == true`), O
   - No existe `/config_sistema/bootstrap` y en la misma transacción atómica se crea `/config_sistema/bootstrap` (`existsAfter(...)`).
   Todos los usuarios posteriores solo pueden auto-registrarse con `rol == 'pendiente'` y `estado == 'pendiente'` y sin permisos (`permisosModulos.size() == 0`).
3. **Cero Acceso para Cuentas Pendientes o Bloqueadas**: Las cuentas con `estado != 'activo'` o `rol == 'pendiente'` no pueden leer ni escribir ninguna colección de negocio (`generales`, `control_combustible`, `electricidad`, `distribuciones`, `grupo_electrogeno`).
4. **Control Granular Lectura/Escritura por Módulo**:
   - Cada módulo operativo exige `hasModuleRead('<modulo>')` en `get`/`list` y `hasModuleWrite('<modulo>')` en `create`/`update`/`delete`.
   - Un usuario nunca puede auto-modificar `rol`, `estado` ni `permisosModulos` en su propio documento `perfiles_usuario`.
5. **Validación Estricta de Esquema (`isValid[Entity]`)**: Toda operación `create` y `update` valida tipos, longitudes máximas, enums y ausencia de campos fantasma (`keys().hasOnly(...)` / `affectedKeys().hasOnly(...)`).
6. **Validación de IDs de Ruta (`isValidId`)**: Todo `docId` en operaciones unitarias debe cumplir `^[a-zA-Z0-9_\-]+$` y longitud `<= 128`.

## 2. Dirty Dozen Payloads (Vectores de Ataque Bloqueados)
1. **Self-Privilege Escalation on Create**: Usuario nuevo intenta crear `perfiles_usuario/{uid}` con `rol: 'administrador', estado: 'activo'` cuando `config_sistema/bootstrap` ya existe -> Rechazado (`PERMISSION_DENIED`).
2. **Self-Privilege Escalation on Update**: Usuario activo intenta actualizar su propio `perfiles_usuario/{uid}` cambiando `rol` o `permisosModulos` -> Rechazado (`PERMISSION_DENIED`).
3. **Unverified Email Spoofing**: Token con `email: 'yanoskyacosta@gmail.com'` y `email_verified: false` -> Rechazado (`PERMISSION_DENIED`).
4. **PII Harvesting (`list` on `perfiles_usuario`)**: Usuario `operador` o `pendiente` intenta listar `perfiles_usuario` -> Rechazado (`PERMISSION_DENIED`).
5. **Pending User Read Bypass**: Usuario `pendiente` intenta `get` o `list` en `combustibles` o `autolecturas_electricas` -> Rechazado (`PERMISSION_DENIED`).
6. **Blocked User Write Bypass**: Usuario `bloqueado` intenta escribir en `movimientos_combustible` -> Rechazado (`PERMISSION_DENIED`).
7. **Consultor Write Escalation**: Usuario `consultor` con `lectura` intenta `create` o `update` en `autolecturas_electricas` -> Rechazado (`PERMISSION_DENIED`).
8. **Shadow Field Injection**: Usuario autorizado intenta enviar un campo fantasma `isAdmin: true` en `vehiculos` -> Rechazado por `keys().hasOnly(...)`.
9. **Path ID Poisoning**: Intento de crear documento con ID de 500 caracteres o caracteres `$ / ..` -> Rechazado por `isValidId()`.
10. **String Resource Exhaustion**: Intento de enviar `observaciones` de 100 KB -> Rechazado por `.size() <= 500`.
11. **Bootstrap Re-Claim Attack**: Segundo usuario intenta sobrescribir `/config_sistema/bootstrap` -> Rechazado (`allow update, delete: if false`).
12. **Role Tampering by Non-Admin**: Operador intenta crear o modificar un rol en `roles_sistema` -> Rechazado (`isAdmin()` requerido).
