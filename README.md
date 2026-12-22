# EAAAM — Sistema de Gestión Empresarial

Aplicación web para la gestión administrativa y operativa de la **Empresa de Acueducto y Alcantarillado Aguas Mariel (EAAAM)**.

## Arquitectura actual

- **Frontend SPA**: React 19 + TypeScript + Vite 8 + Tailwind CSS 4.
- **Autenticación y datos**: Firebase Authentication (Google y Correo/Contraseña para cuentas internas creadas por un administrador) y Cloud Firestore (`firebase-applet-config.json`).
- **Sin backend propio**: Actualmente **no existe `server.ts`, rutas `/api/*`, ni `firebase-admin`**. Todas las lecturas y escrituras se ejecutan desde el navegador protegidas por `firestore.rules`.
- **Despliegue**: Build estático en `dist/` (`npm run build`). No hay `vercel.json` configurado en el repositorio; si se publica en un hosting estático (Firebase Hosting, Vercel, Netlify, etc.), configurar fallback SPA hacia `index.html`.

## Variables y configuración (local vs despliegue)

| Archivo / Variable | Dónde se usa | ¿Es secreta? | Notas |
| --- | --- | --- | --- |
| `firebase-applet-config.json` | Cliente (build y local) | No (config pública de Firebase) | Define `projectId`, `appId`, `apiKey`, `authDomain` y `firestoreDatabaseId` (`ai-studio-eaaam-83fc690b-f29b-495d-9502-2f02b0242434`). |
| `GEMINI_API_KEY` (`.env.example`) | Opcional en entorno de plantilla | Sí (si se usara en servidor) | **No utilizada** por el código cliente actual (`src/`). No colocar claves privadas en variables `VITE_*`. |
| `DISABLE_HMR` | Solo `vite.config.ts` en entorno alojado | No | Gestionada automáticamente por el entorno de desarrollo. |

> **Importante**: nunca guardes archivos JSON de cuenta de servicio (`service_account`), llaves privadas ni `firebase-admin` en el repositorio.

## Requisitos y ejecución local (Windows, Linux y macOS)

1. Instalar **Node.js 20+**.
2. Instalar dependencias:
   ```bash
   npm install
   ```
3. Iniciar el entorno de desarrollo (puerto `3000`):
   ```bash
   npm run dev
   ```
4. Comandos disponibles (multiplataforma):
   - `npm run lint`: verificación de tipos con `tsc --noEmit`.
   - `npm run build`: compilación de producción en `dist/`.
   - `npm run preview`: vista previa local del build.
   - `npm run clean`: elimina `dist` y `server.js` usando Node (`fs.rmSync`, compatible con Windows CMD/PowerShell y Unix).
   - `npm run audit:security`: auditoría estática local de `firestore.rules`, secretos, scripts y configuración (no requiere Java).
   - `npm run test:rules`: ejecuta `firestore.rules.test.ts` contra el emulador local de Firestore (**requiere Java**).

## Pruebas de reglas con el emulador de Firestore

Para ejecutar la suite de permisos y roles en local:

1. Instalar **Java JDK 17 o 21** y comprobar con `java -version`:
   - Windows (winget): `winget install EclipseAdoptium.Temurin.21.JDK`
   - Ubuntu/Debian: `sudo apt-get update && sudo apt-get install -y openjdk-21-jdk`
   - macOS (Homebrew): `brew install openjdk@21`
2. Instalar la dependencia de pruebas (si aún no está instalada):
   ```bash
   npm install -D @firebase/rules-unit-testing
   ```
3. Ejecutar la suite contra el emulador local (usa `firebase.json` y `firestore.rules`):
   ```bash
   npm run test:rules
   ```
4. Validar sintaxis y buenas prácticas de reglas:
   ```bash
   npx eslint firestore.rules
   ```

## Seguridad, roles y decisiones pendientes

- **Roles soportados**: `administrador`, `operador`, `consultor` (solo lectura) y `pendiente` (sin acceso a datos de negocio). También se admiten roles personalizados en `roles_sistema`.
- **Autorización y aislamiento**:
  - `firestore.rules` mantiene denegación global por defecto (`match /{document=**} { allow read, write: if false; }`).
  - No existe acceso anónimo a colecciones de negocio, `perfiles_usuario`, `roles_sistema`, `config_sistema` ni `test/connection`.
  - Un usuario no puede autoasignarse rol `administrador`, cambiar `estado`, alterar `permisosModulos` ni suplantar otro correo en `perfiles_usuario`.
  - La bandera `nivelBase == 'pendiente'` en roles personalizados bloquea lecturas y escrituras aunque existan permisos por defecto.
- **Limitaciones y decisiones que requieren revisión del propietario**:
  1. **Cuentas internas por usuario/contraseña (`@usuarios.eaaam.local`)**: no tienen buzón para verificar correo, por lo que `isSignedInAndVerified()` acepta `sign_in_provider == 'password'` siempre que exista un perfil activo en `perfiles_usuario`. **Requisito crítico**: restringir o deshabilitar el autorregistro público de Correo/Contraseña en Firebase Console y crear cuentas internas únicamente desde el panel de Administración.
  2. **Cambio obligatorio de contraseña (`debeCambiarPassword`)**: al no existir servidor propio, el cliente actualiza este campo en Firestore tras llamar a `updatePassword()`. La verificación estricta del lado servidor requeriría un backend o Cloud Functions.
  3. **Eliminación de cuentas en Firebase Auth**: eliminar un usuario desde la app borra únicamente su documento en `perfiles_usuario` (revocando su acceso a Firestore y a la interfaz en tiempo real), pero la cuenta en Firebase Authentication debe eliminarse manualmente en Firebase Console.
  4. **Dependencia transitiva reportada por `bun audit`**: `@grpc/grpc-js@1.9.16` (arrastrada por `firebase`) presenta avisos de seguridad en versiones `<1.13.6`. Se recomienda revisar actualizaciones compatibles del SDK `firebase` cuando estén disponibles.

## Respaldos, exportaciones y `localStorage`

- **Estado de `localStorage`**: los archivos `src/data/distribucionesDefaults.ts` y `src/data/grupoElectrogenoDefaults.ts` conservan funciones auxiliares (`load*State`/`save*State`), pero actualmente **no están conectadas** al flujo vivo: todos los datos operativos se guardan y leen desde Firestore. No se eliminan datos locales existentes.
- **Límites de privacidad en navegador**: cualquier archivo guardado en `localStorage` o descargado como CSV/Excel/PDF queda en el equipo del usuario fuera del control de Firebase Auth y sin cifrado adicional por la aplicación.
- **Protección de exportaciones**:
  - Las exportaciones CSV y Excel (`.xls`) neutralizan prefijos de fórmula (`=`, `+`, `-`, `@`) y escapan HTML.
  - Guarda los archivos exportados en carpetas con acceso restringido o cifrado de disco, evita enviarlos por canales públicos y elimínalos de equipos compartidos.
- **Importación y verificación de restauración**:
  - `DistribucionesJsonImportModal` valida tamaño máximo (`5 MB`) y estructura base (`sheets`) antes de previsualizar.
  - Antes de confirmar una importación: revisa el resumen de registros nuevos/duplicados y alertas, confirma en un entorno de prueba o respaldo previo cuando sea posible y verifica después los totales de litros/importes en los submenús de control.

## Pasos manuales requeridos en Firebase Console

1. **Authentication → Sign-in method**:
   - Confirmar que **Google** está habilitado y revisar **Authorized domains** (añadir solo los dominios propios autorizados).
   - Revisar **Email/Password**: habilitar solo si se usan cuentas internas `@usuarios.eaaam.local` y evitar enlaces/registros públicos abiertos.
2. **Authentication → Users**:
   - Revisar cuentas activas y eliminar cuentas dadas de baja que ya no tengan perfil en `perfiles_usuario`.
3. **Firestore → Datos (`ai-studio-eaaam-83fc690b-f29b-495d-9502-2f02b0242434`)**:
   - Verificar `config_sistema/bootstrap`, `roles_sistema` (`administrador`, `operador`, `consultor`, `pendiente`) y el perfil `administrador` activo del propietario.
4. **Firestore → Reglas (revisión y despliegue manual)**:
   - Comparar las reglas actualmente desplegadas en Firebase Console con `firestore.rules` local.
   - Ejecutar `npm run test:rules` localmente con Java antes de desplegar manualmente:
     ```bash
     firebase deploy --only firestore:rules
     ```
   - *(Esta revisión de seguridad local no ha desplegado ningún cambio a producción).*
