/**
 * Auditoría estática de seguridad y configuración local para EAAAM.
 * Ejecutable sin Java mediante: npm run audit:security
 *
 * Verifica:
 * 1. Ausencia de claves privadas o credenciales de servidor en el repositorio.
 * 2. Configuración segura de firestore.rules (denegación por defecto, sin accesos anónimos,
 *    autorización RBAC y validaciones de esquema en todas las colecciones).
 * 3. Coherencia básica entre firebase-applet-config.json, firebase.json y package.json.
 * 4. Disponibilidad de Java y dependencias para ejecutar el emulador de Firestore.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

interface CheckResult {
  name: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  detail: string;
}

const rootDir = process.cwd();
const results: CheckResult[] = [];

function record(name: string, status: 'PASS' | 'WARN' | 'FAIL', detail: string) {
  results.push({ name, status, detail });
}

function readText(relPath: string): string | null {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, 'utf8');
}

function walkSourceFiles(dirRel: string, exts: Set<string>): string[] {
  const start = path.join(rootDir, dirRel);
  if (!fs.existsSync(start)) return [];
  const collected: string[] = [];

  const visit = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else if (exts.has(path.extname(entry.name))) {
        collected.push(path.relative(rootDir, full));
      }
    }
  };
  visit(start);
  return collected;
}

// 1. Verificar ausencia de claves privadas / cuentas de servicio en código y config
const secretPatterns: { label: string; regex: RegExp }[] = [
  { label: 'Llave privada PEM', regex: /-----BEGIN (RSA |EC |)PRIVATE KEY-----/ },
  { label: 'JSON de cuenta de servicio', regex: /"type"\s*:\s*"service_account"/ },
  { label: 'Uso de firebase-admin en cliente', regex: /from\s+['"]firebase-admin/ },
];

const clientFilesToScan = [
  ...walkSourceFiles('src', new Set(['.ts', '.tsx', '.js', '.jsx', '.json'])),
  'firebase-applet-config.json',
  'firebase.json',
  '.env.example',
  'vite.config.ts',
].filter((rel) => fs.existsSync(path.join(rootDir, rel)));

let secretsFound = 0;
for (const rel of clientFilesToScan) {
  const content = readText(rel) ?? '';
  for (const pat of secretPatterns) {
    if (pat.regex.test(content)) {
      record(`Secretos (cliente): ${rel}`, 'FAIL', `Se detectó coincidencia de "${pat.label}".`);
      secretsFound += 1;
    }
  }
}

const serverFilesToScan = [
  ...walkSourceFiles('server', new Set(['.ts', '.tsx', '.js', '.jsx', '.json'])),
  'server.ts',
].filter((rel) => fs.existsSync(path.join(rootDir, rel)));

for (const rel of serverFilesToScan) {
  const content = readText(rel) ?? '';
  for (const pat of secretPatterns.slice(0, 2)) {
    if (pat.regex.test(content)) {
      record(`Secretos (servidor): ${rel}`, 'FAIL', `Se detectó coincidencia de "${pat.label}".`);
      secretsFound += 1;
    }
  }
  if (/from\s+['"]firebase-admin\/(firestore|storage)/.test(content)) {
    record(
      `Starter Tier IAM: ${rel}`,
      'WARN',
      'Usa firebase-admin/firestore o storage, lo cual requiere IAM/Blaze (no disponible en Starter Tier).'
    );
  }
}

if (secretsFound === 0) {
  record(
    'Secretos y aislamiento cliente/servidor',
    'PASS',
    `Escaneados ${clientFilesToScan.length} archivos cliente y ${serverFilesToScan.length} archivos servidor sin llaves privadas, cuentas de servicio ni firebase-admin en src/.`
  );
}

const hasLegacySqlDir = fs.existsSync(path.join(rootDir, 'src/db'));
record(
  'Fuente única de verdad (Firestore)',
  hasLegacySqlDir ? 'FAIL' : 'PASS',
  hasLegacySqlDir
    ? 'Aún existe src/db/, generando ambigüedad frente a Firestore.'
    : 'No existen esquemas SQL/Drizzle paralelos; Cloud Firestore es la única base operativa.'
);

const readmeContent = readText('README.md') ?? '';
const envExampleContent = readText('.env.example') ?? '';
const hasDocContradiction =
  /no existe\s+`?server\.ts`?/i.test(readmeContent) ||
  /no existe\s+`?server\.ts`?/i.test(envExampleContent);
record(
  'Coherencia documentación vs código',
  hasDocContradiction ? 'FAIL' : 'PASS',
  hasDocContradiction
    ? 'README.md o .env.example aún afirman que no existe server.ts.'
    : 'README.md y .env.example reflejan la arquitectura real (SPA + Express server.ts + Firestore).'
);

// 2. Auditar firestore.rules
const rules = readText('firestore.rules');
if (!rules) {
  record('firestore.rules', 'FAIL', 'No se encontró firestore.rules en la raíz del proyecto.');
} else {
  const hasDefaultDeny =
    /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/.test(rules);
  record(
    'Denegación global por defecto',
    hasDefaultDeny ? 'PASS' : 'FAIL',
    hasDefaultDeny
      ? 'Existe match /{document=**} { allow read, write: if false; }.'
      : 'Falta la regla de denegación global por defecto.'
  );

  const openRulePattern = /allow\s+(read|write|get|list|create|update|delete)[^;]*:\s*if\s+true\s*;/g;
  const openMatches = rules.match(openRulePattern) ?? [];
  record(
    'Reglas abiertas (if true)',
    openMatches.length === 0 ? 'PASS' : 'FAIL',
    openMatches.length === 0
      ? 'No se encontraron reglas allow ... if true.'
      : `Se encontraron ${openMatches.length} reglas abiertas: ${openMatches.join(', ')}`
  );

  // Verificar que todas las colecciones de negocio exigen isSignedInAndVerified y validación en create/update
  const matchBlocks = [...rules.matchAll(/match\s+\/([a-zA-Z0-9_]+)\/\{([a-zA-Z0-9_]+)\}\s*\{([\s\S]*?)\n\s*\}/g)];
  let unprotectedBlocks = 0;
  let unvalidatedWrites = 0;
  for (const [, colName, , body] of matchBlocks) {
    if (!body.includes('isSignedInAndVerified()') && !body.includes('isSignedIn()')) {
      record(`Colección ${colName}`, 'FAIL', 'No exige autenticación en sus reglas.');
      unprotectedBlocks += 1;
    }
    if (/allow\s+(create|update)/.test(body) && !/isValid[A-Z]/.test(body)) {
      record(`Validación ${colName}`, 'FAIL', 'Tiene create/update sin helper de validación isValid*.');
      unvalidatedWrites += 1;
    }
  }
  if (unprotectedBlocks === 0) {
    record(
      'Autenticación en colecciones',
      'PASS',
      `Las ${matchBlocks.length} reglas de colección verificadas exigen sesión autenticada.`
    );
  }
  if (unvalidatedWrites === 0) {
    record(
      'Validación de esquema en escrituras',
      'PASS',
      'Todas las colecciones con create/update aplican funciones isValid*.'
    );
  }

  // Verificar ausencia de correo administrador fijo (backdoor eliminado en Fase 2)
  const clientCodeCombined = clientFilesToScan.map((rel) => readText(rel) ?? '').join('\n');
  const hasHardcodedAdmin =
    /isBootstrappedAdminEmail/.test(rules) ||
    /BOOTSTRAP_ADMIN_EMAIL/.test(clientCodeCombined) ||
    /yanoskyacosta@gmail\.com/i.test(rules) ||
    /yanoskyacosta@gmail\.com/i.test(clientCodeCombined);
  record(
    'Sin correo administrador fijo',
    hasHardcodedAdmin ? 'FAIL' : 'PASS',
    hasHardcodedAdmin
      ? 'Se detectó correo administrador fijo o helper isBootstrappedAdminEmail en reglas o cliente.'
      : 'Bootstrap formalizado exclusivamente mediante /config_sistema/bootstrap atómico.'
  );

  // Verificar coherencia RBAC: hasModuleWrite hereda de roles_sistema y bloquea debeCambiarPassword
  const hasWriteFallback =
    /function\s+hasModuleWrite\(mod\)[\s\S]*?roles_sistema[\s\S]*?permisosPorDefecto/.test(rules);
  record(
    'Coherencia hasModuleWrite vs UI',
    hasWriteFallback ? 'PASS' : 'FAIL',
    hasWriteFallback
      ? 'hasModuleWrite(mod) hereda permisosPorDefecto desde roles_sistema igual que la UI.'
      : 'hasModuleWrite(mod) no hereda permisos predeterminados del rol.'
  );

  const hasPasswordProfileGate =
    /sign_in_provider\s*==\s*'password'\s*&&\s*hasProfileDoc\(\)/.test(rules) &&
    /hasCompletedPasswordChange\(\)/.test(rules);
  record(
    'Endurecimiento cuentas password',
    hasPasswordProfileGate ? 'PASS' : 'FAIL',
    hasPasswordProfileGate
      ? 'isSignedInAndVerified() exige perfil existente para password y bloquea negocio si debeCambiarPassword == true.'
      : 'Falta exigir hasProfileDoc() o bloqueo de debeCambiarPassword en firestore.rules.'
  );

  const periodLockedCols = [
    'movimientos_combustible',
    'movimientos_fincimex',
    'modelo_5073_entregas',
    'lubricantes_saldos_iniciales',
    'lubricantes_movimientos',
    'lubricantes_conciliaciones',
    'autolecturas_electricas',
    'electricidad_planes_mensuales',
    'electricidad_planes_servicios',
    'distribuciones_planes',
    'distribuciones_asignaciones',
    'distribuciones_diarias',
    'distribuciones_detalles',
    'otros_abastecimientos',
    'distribuciones_boletas_asignacion',
    'gee_operaciones',
    'gee_une_mensual',
    'operaciones_bombeo_diario',
  ];
  const missingPeriodGuards = periodLockedCols.filter((colName) => {
    const match = matchBlocks.find((m) => m[1] === colName);
    return !match || !match[3].includes('isPeriodOpenForModule(');
  });
  const hasPeriodLockCollection =
    /match\s+\/periodos_cerrados\/\{periodId\}/.test(rules) &&
    missingPeriodGuards.length === 0;
  record(
    'Bloqueo de períodos contables en reglas',
    hasPeriodLockCollection ? 'PASS' : 'FAIL',
    hasPeriodLockCollection
      ? `periodos_cerrados configurado y isPeriodOpenForModule aplicado a las ${periodLockedCols.length} colecciones operativas.`
      : `Falta match /periodos_cerrados o isPeriodOpenForModule en: ${missingPeriodGuards.join(', ')}`
  );

  // Avisos de diseño conocidos para revisión del propietario (Starter Tier)
  if (rules.includes("sign_in_provider == 'password'")) {
    record(
      'Modo cuentas password (Starter Tier)',
      'WARN',
      'isSignedInAndVerified() admite cuentas internas password solo si ya existe perfiles_usuario; el autorregistro público con password exige registro_publico.allowSelfRegistration == true.'
    );
  }
  if (rules.includes("'debeCambiarPassword'")) {
    record(
      'Límite SPA: debeCambiarPassword',
      'WARN',
      'El bloqueo de acceso a negocio aplica en reglas mientras debeCambiarPassword == true; el cambio en Auth sigue siendo cliente (Starter Tier sin Cloud Functions).'
    );
  }
}

// 2b. Verificar seguridad del motor de respaldo y restauración (Fase 5)
const backupTypes = readText('src/types/backup.ts') ?? '';
const backupEngine = readText('src/services/backupEngine.ts') ?? '';
const backupCollectionsBlock =
  backupTypes.match(
    /export const BACKUP_COLLECTIONS[\s\S]*?export const BACKUP_PROTECTED_EXCLUDED_LABELS/
  )?.[0] ?? '';
const excludesProfilesAndPresence =
  backupCollectionsBlock.length > 0 &&
  !/name:\s*'perfiles_usuario'/.test(backupCollectionsBlock) &&
  !/name:\s*'presencia_usuarios'/.test(backupCollectionsBlock);
const protectsBootstrapDoc =
  /name:\s*'config_sistema'[\s\S]*?singleDocIds:\s*\[\s*'registro_publico'\s*\]/.test(
    backupCollectionsBlock
  ) && !/singleDocIds:[^\]]*'bootstrap'/.test(backupCollectionsBlock);
const protectsPeriodsAndAudit =
  /name:\s*'periodos_cerrados'[\s\S]*?restorable:\s*false/.test(backupCollectionsBlock) &&
  /name:\s*'auditoria_eventos'[\s\S]*?restorable:\s*false/.test(backupCollectionsBlock);
const usesSha256 = backupEngine.includes('SHA-256');
const backupSafe =
  excludesProfilesAndPresence &&
  protectsBootstrapDoc &&
  protectsPeriodsAndAudit &&
  usesSha256;
record(
  'Seguridad de respaldo y restauración (SHA-256)',
  backupSafe ? 'PASS' : 'FAIL',
  backupSafe
    ? 'Respaldo excluye perfiles_usuario, presencia_usuarios y config_sistema/bootstrap; protege periodos_cerrados y auditoria_eventos (no restaurables) y valida SHA-256.'
    : 'Revisar exclusiones protegidas en src/types/backup.ts o verificación SHA-256 en src/services/backupEngine.ts.'
);

// 3. Coherencia de configuración y scripts npm
const fbConfigRaw = readText('firebase-applet-config.json');
const fbJsonRaw = readText('firebase.json');
if (fbConfigRaw && fbJsonRaw) {
  const fbConfig = JSON.parse(fbConfigRaw) as { projectId?: string; firestoreDatabaseId?: string };
  const fbJson = JSON.parse(fbJsonRaw) as { firestore?: { database?: string; rules?: string } };
  const dbMatches = fbConfig.firestoreDatabaseId === fbJson.firestore?.database;
  record(
    'Coherencia firebase.json',
    dbMatches ? 'PASS' : 'FAIL',
    dbMatches
      ? `Database ID alineado (${fbConfig.firestoreDatabaseId}).`
      : `Discrepancia: firebase-applet-config.json=${fbConfig.firestoreDatabaseId} vs firebase.json=${fbJson.firestore?.database}`
  );
} else {
  record('Coherencia firebase.json', 'FAIL', 'Falta firebase-applet-config.json o firebase.json.');
}

const pkgRaw = readText('package.json');
if (pkgRaw) {
  const pkg = JSON.parse(pkgRaw) as { scripts?: Record<string, string>; devDependencies?: Record<string, string>; dependencies?: Record<string, string> };
  const cleanScript = pkg.scripts?.clean ?? '';
  const isCrossPlatformClean = !cleanScript.includes('rm -rf');
  record(
    'Script clean multiplataforma',
    isCrossPlatformClean ? 'PASS' : 'WARN',
    isCrossPlatformClean
      ? `Script compatible con Windows/Unix: ${cleanScript}`
      : `El script clean usa "rm -rf" y puede fallar en Windows CMD/PowerShell: ${cleanScript}`
  );

  const hasRulesTestingPkg = Boolean(
    pkg.devDependencies?.['@firebase/rules-unit-testing'] ||
      pkg.dependencies?.['@firebase/rules-unit-testing']
  );
  record(
    'Dependencia @firebase/rules-unit-testing',
    hasRulesTestingPkg ? 'PASS' : 'FAIL',
    hasRulesTestingPkg
      ? 'Declarada en package.json.'
      : 'No declarada en package.json.'
  );

  const hasVitestPkg = Boolean(pkg.devDependencies?.['vitest'] || pkg.dependencies?.['vitest']);
  record(
    'Dependencia vitest',
    hasVitestPkg ? 'PASS' : 'WARN',
    hasVitestPkg ? 'Declarada en package.json.' : 'No declarada en package.json.'
  );
}

// 4. Disponibilidad de Java para Firestore Emulator
let hasJava = false;
try {
  execSync('java -version', { stdio: 'ignore' });
  hasJava = true;
} catch {
  hasJava = false;
}
record(
  'Runtime Java (Firestore Emulator)',
  hasJava ? 'PASS' : 'WARN',
  hasJava
    ? 'Java disponible; puedes ejecutar: npm run test:rules'
    : 'Java no está instalado en este entorno local (se ejecuta en CI con JDK 21).'
);

// 5. Resumen
let failed = 0;
let warned = 0;
console.log('\n=== Auditoría local de seguridad y configuración (EAAAM) ===\n');
for (const r of results) {
  if (r.status === 'FAIL') failed += 1;
  if (r.status === 'WARN') warned += 1;
  console.log(`[${r.status}] ${r.name}: ${r.detail}`);
}
console.log(`\nResumen: ${results.length - failed - warned} PASS, ${warned} WARN, ${failed} FAIL\n`);

if (failed > 0) {
  process.exit(1);
}
