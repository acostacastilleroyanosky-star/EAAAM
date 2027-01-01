# Especificación de Seguridad Firestore · EAAAM

## 1. Invariantes de Datos y Acceso (RBAC + Zero-Trust)
1. **Aislamiento de PII (`perfiles_usuario`)**: Ningún usuario no-administrador puede listar ni leer perfiles de otros usuarios (`get` limitado a `isOwner(userId) || isAdmin()`, `list` exclusivo de `isAdmin()`).
2. **Primer Administrador Atómico y Cero Correos Fijos**: No existen correos administrativos quemados en reglas ni cliente. Un usuario nuevo autenticado con correo verificado (no `password`) solo puede crear su propio perfil con `rol == 'administrador'` y `estado == 'activo'` si no existe `/config_sistema/bootstrap` y en la misma transacción atómica crea `/config_sistema/bootstrap` (`existsAfter(...)`). Todos los usuarios posteriores solo pueden registrarse con `rol == 'pendiente'`, `estado == 'pendiente'` y sin permisos (`permisosModulos.size() == 0`).
3. **Cuentas Internas `password` y Autorregistro Público**:
   - Una cuenta con proveedor `password` y `email_verified == false` solo supera `isSignedInAndVerified()` si ya posee perfil autorizado en `perfiles_usuario` con `authMethod == 'password'`.
   - El autorregistro público con `password` (`email_verified == true`) solo puede crear su perfil `pendiente` si `config_sistema/registro_publico.allowSelfRegistration == true`.
4. **Bloqueo Operativo Durante Cambio Obligatorio de Contraseña**: Mientras `debeCambiarPassword == true` en `perfiles_usuario`, `isActiveUser()` y `isAdmin()` devuelven `false`, impidiendo leer o escribir colecciones de negocio hasta completar el cambio de contraseña.
5. **Cero Acceso para Cuentas Pendientes, Bloqueadas o con Rol Huérfano**: Las cuentas con `estado != 'activo'`, `rol == 'pendiente'` o rol personalizado inexistente en `roles_sistema` no pueden leer ni escribir ninguna colección de negocio.
6. **Control Granular Lectura/Escritura por Módulo (Alineado UI ↔ Reglas)**:
   - Cada módulo operativo exige `hasModuleRead('<modulo>')` en `get`/`list` y `hasModuleWrite('<modulo>')` en `create`/`update`/`delete`.
   - Si el módulo no está explícitamente en `perfiles_usuario.permisosModulos`, tanto `hasModuleRead` como `hasModuleWrite` heredan `roles_sistema[rol].permisosPorDefecto[mod]`.
   - Los módulos `dashboard`, `reportes` y `usuarios`, así como cuentas `consultor`, nunca reciben escritura vía `hasModuleWrite`.
   - Un usuario nunca puede auto-modificar `rol`, `estado` ni `permisosModulos` en su propio documento `perfiles_usuario`.
7. **Validación Estricta de Esquema (`isValid[Entity]`) e IDs (`isValidId`)**: Toda operación `create` y `update` valida tipos, longitudes máximas, enums y ausencia de campos fantasma (`keys().hasOnly(...)` / `affectedKeys().hasOnly(...)`), con IDs `^[a-zA-Z0-9_\-]+$` de longitud `<= 128`.

## 2. Dirty Dozen Payloads (Vectores de Ataque Bloqueados)
1. **Self-Privilege Escalation on Create**: Usuario nuevo intenta crear `perfiles_usuario/{uid}` con `rol: 'administrador', estado: 'activo'` cuando `config_sistema/bootstrap` ya existe -> Rechazado (`PERMISSION_DENIED`).
2. **Self-Privilege Escalation on Update**: Usuario activo intenta actualizar su propio `perfiles_usuario/{uid}` cambiando `rol` o `permisosModulos` -> Rechazado (`PERMISSION_DENIED`).
3. **Unverified Email & Unprofiled Password Spoofing**: Cuenta `password` con `email_verified: false` sin perfil en `perfiles_usuario` o cuenta Google sin `email_verified: true` -> Rechazado (`PERMISSION_DENIED`).
4. **Disabled Self-Registration Bypass**: Usuario `password` intenta crear su perfil `pendiente` cuando `config_sistema/registro_publico.allowSelfRegistration == false` -> Rechazado (`PERMISSION_DENIED`).
5. **Provisional Password Workspace Bypass**: Usuario activo con `debeCambiarPassword: true` intenta leer o escribir en `combustibles` o `areas` -> Rechazado (`PERMISSION_DENIED`).
6. **PII Harvesting (`list` on `perfiles_usuario`)**: Usuario `operador` o `pendiente` intenta listar `perfiles_usuario` -> Rechazado (`PERMISSION_DENIED`).
7. **Pending / Blocked / Orphan-Role Access Bypass**: Usuario `pendiente`, `bloqueado` o con rol eliminado intenta leer o escribir colecciones de negocio -> Rechazado (`PERMISSION_DENIED`).
8. **Consultor Write Escalation**: Usuario `consultor` con `lectura` intenta `create` o `update` en `areas` o `autolecturas_electricas` -> Rechazado (`PERMISSION_DENIED`).
9. **Shadow Field Injection**: Usuario autorizado intenta enviar un campo fantasma `allowedEmails` o `isAdmin: true` en `areas` -> Rechazado por `keys().hasOnly(...)`.
10. **Path ID Poisoning**: Intento de crear documento con ID con espacios o caracteres `$ / ..` -> Rechazado por `isValidId()`.
11. **Bootstrap Re-Claim Attack**: Segundo usuario intenta sobrescribir o borrar `/config_sistema/bootstrap` -> Rechazado (`allow update, delete: if false`).
12. **Role Tampering by Non-Admin**: Operador intenta crear, modificar o eliminar un rol en `roles_sistema` -> Rechazado (`isAdmin()` requerido).
