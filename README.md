# EAAAM — Sistema de Gestión Empresarial

Aplicación web para la gestión administrativa y operativa de la **Empresa de Acueducto y Alcantarillado Aguas Mariel (EAAAM)**.

## Arquitectura actual

- **Frontend SPA (`src/`)**: React 19 + TypeScript 7 + Vite 8 + Tailwind CSS 4.
- **Fuente única de verdad**: **Cloud Firestore** (`ai-studio-eaaam-83fc690b-f29b-495d-9502-2f02b0242434`) y **Firebase Authentication** (Google y Correo/Contraseña para cuentas internas creadas por un administrador). No existe base SQL/PostgreSQL ni esquemas Drizzle.
- **Servidor HTTP ligero (`server.ts` + `server/`)**: Express 4 separado del código cliente (`src/`). Provee:
  - En desarrollo: middleware de Vite en el puerto `3000`.
  - En producción (`npm run build` + `npm start`): servicio de archivos estáticos desde `dist/` con fallback SPA.
  - Rutas `/api/*`: `/api/health`, `/api/config/public`, rate limiting (`/api/auth/attempt-guard`, `/api/auth/reset-notice`) y verificación criptográfica de tokens (`/api/auth/session`) con `firebase-admin/auth` (`verifyIdToken`, compatible sin permisos IAM).
- **Alcance del plan gratuito (Starter Tier AI Studio)**: El contenedor no posee credenciales IAM de servidor para leer/escribir Firestore desde `firebase-admin` ni para ejecutar `createUser`/`deleteUser` o Cloud Functions. Todas las operaciones operativas en Firestore pasan directamente por `firestore.rules`.

## Variables y configuración (local vs despliegue)

| Archivo / Variable | Dónde se usa | ¿Es secreta? | Notas |
| --- | --- | --- | --- |
| `firebase-applet-config.json` | Cliente y `projectId` en servidor | No (config pública de Firebase) | Define `projectId`, `appId`, `apiKey`, `authDomain` y `firestoreDatabaseId` (`ai-studio-eaaam-83fc690b-f29b-495d-9502-2f02b0242434`). |
| `PORT` (`.env.example`) | `server/config.ts` | No | Puerto HTTP del servidor Express (por defecto `3000`). |
| `NODE_ENV` | `server.ts` | No | En `production` (o ejecutando `npm start` con `--prod`) sirve `dist/`. |
| `DISABLE_HMR` | Solo `vite.config.ts` en entorno alojado | No | Gestionada automáticamente por el entorno de desarrollo. |

> **Importante**: nunca guardes archivos JSON de cuenta de servicio (`service_account`), llaves privadas ni importes `firebase-admin` dentro de `src/`.

## Requisitos y ejecución local (Windows, Linux y macOS)

1. Instalar **Node.js 22+**.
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
   - `npm run lint:rules`: validación estática de `firestore.rules` con ESLint y `@firebase/eslint-plugin-security-rules`.
   - `npm run build`: compilación de producción en `dist/`.
   - `npm run start`: inicia `server.ts --prod` sirviendo `dist/` y `/api/*`.
   - `npm run clean`: elimina `dist` y `server.js` usando Node (`fs.rmSync`, compatible con Windows CMD/PowerShell y Unix).
   - `npm run audit:security`: auditoría estática local de `firestore.rules`, aislamiento cliente/servidor, secretos, scripts y configuración (no requiere Java).
   - `npm run test:unit`: ejecuta las pruebas unitarias con Vitest.
   - `npm run test:rules`: ejecuta `firestore.rules.test.ts` contra el emulador local de Firestore (**requiere Java JDK 17+ o 21+**).

## Integración continua (CI) y Emulador de Firestore

El repositorio incluye `.github/workflows/ci.yml` con Node 22 y JDK 21 (Temurin) para ejecutar automáticamente en cada push o pull request:
- `npm run lint`
- `npm run lint:rules`
- `npm run build`
- `npm run audit:security`
- `npm run test:unit`
- `npm run test:rules`

Para ejecutar `npm run test:rules` en local:
1. Instalar **Java JDK 17 o 21** y comprobar con `java -version`:
   - Windows (winget): `winget install EclipseAdoptium.Temurin.21.JDK`
   - Ubuntu/Debian: `sudo apt-get update && sudo apt-get install -y openjdk-21-jdk`
   - macOS (Homebrew): `brew install openjdk@21`
2. Ejecutar:
   ```bash
   npm run test:rules
   ```

## Seguridad, roles y limitaciones de plataforma

- **Roles soportados**: `administrador`, `operador`, `consultor` (solo lectura) y `pendiente` (sin acceso a datos de negocio), además de roles personalizados en `roles_sistema`.
- **Autorización y aislamiento**:
  - `firestore.rules` mantiene denegación global por defecto (`match /{document=**} { allow read, write: if false; }`).
  - No existe acceso anónimo a colecciones de negocio, `perfiles_usuario`, `roles_sistema`, `config_sistema` ni `test/connection`.
- **Limitaciones conocidas en Starter Tier (en remediación por fases)**:
  1. **Cuentas internas por usuario/contraseña (`@usuarios.eaaam.local`)**: al no disponer de servidor con IAM para `createUser`/`deleteUser` ni buzón de verificación, **debe mantenerse deshabilitado el autorregistro público en Firebase Console** y usar gestión asistida desde Administración.
  2. **Eliminación de cuentas en Firebase Auth**: eliminar un usuario desde la app revoca su documento en `perfiles_usuario`, pero la cuenta en Firebase Authentication requiere eliminación manual en Firebase Console mientras no exista plan Blaze/IAM.
  3. **Cambio obligatorio de contraseña (`debeCambiarPassword`)**: la verificación estricta del lado servidor requeriría permisos IAM o Cloud Functions.

## Respaldos, períodos contables y `localStorage`

- **Cierre de períodos contables (`periodos_cerrados`)**: administrable en **Usuarios y Roles → Períodos**. Bloquea creación, edición, traslado de fechas y eliminación en las colecciones operativas de los módulos cerrados (`control_combustible`, `distribuciones`, `electricidad`, `grupo_electrogeno`), validado tanto en transacciones de repositorio como en `firestore.rules`.
- **Respaldo y restauración verificada (JSON + SHA-256)**: disponible en **Usuarios y Roles → Respaldo**. Permite exportar colecciones autorizadas de Firestore con manifiesto y hash SHA-256 determinista, verificar integridad localmente antes de restaurar, omitir automáticamente documentos en períodos cerrados y proteger `perfiles_usuario`, `presencia_usuarios`, `config_sistema/bootstrap`, `periodos_cerrados` y `auditoria_eventos`.
- **Estado de `localStorage`**: todos los datos operativos se persisten en Cloud Firestore (únicamente `LoginScreen.tsx` recuerda el último identificador de acceso si el usuario marca la opción en su navegador).
- **Protección de exportaciones**: las exportaciones CSV y Excel (`.xls`) neutralizan prefijos de fórmula (`=`, `+`, `-`, `@`) y escapan HTML.

## Pasos manuales requeridos en Firebase Console

1. **Authentication → Sign-in method**:
   - Confirmar **Google** habilitado y revisar **Authorized domains**.
   - Mantener **Email/Password** restringido únicamente para cuentas internas creadas por el administrador (evitando registro público abierto).
2. **Authentication → Users**:
   - Revisar cuentas activas y eliminar cuentas dadas de baja que ya no tengan perfil en `perfiles_usuario`.
3. **Firestore → Reglas (`ai-studio-eaaam-83fc690b-f29b-495d-9502-2f02b0242434`)**:
   - Ejecutar `npm run test:rules` (local con Java o vía CI) antes de desplegar cambios de `firestore.rules`:
     ```bash
     firebase deploy --only firestore:rules
     ```
