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

const filesToScan = [
  ...walkSourceFiles('src', new Set(['.ts', '.tsx', '.js', '.jsx', '.json'])),
  'firebase-applet-config.json',
  'firebase.json',
  '.env.example',
  'vite.config.ts',
].filter((rel) => fs.existsSync(path.join(rootDir, rel)));

let secretsFound = 0;
for (const rel of filesToScan) {
  const content = readText(rel) ?? '';
  for (const pat of secretPatterns) {
    if (pat.regex.test(content)) {
      record(`Secretos: ${rel}`, 'FAIL', `Se detectó coincidencia de "${pat.label}".`);
      secretsFound += 1;
    }
  }
}
if (secretsFound === 0) {
  record(
    'Secretos y credenciales',
    'PASS',
    `Escaneados ${filesToScan.length} archivos sin llaves privadas, cuentas de servicio ni firebase-admin.`
  );
}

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

  // Avisos de diseño conocidos para revisión del propietario
  if (rules.includes("sign_in_provider == 'password'")) {
    record(
      'Decisión pendiente: cuentas password',
      'WARN',
      'isSignedInAndVerified() admite proveedor password para cuentas internas @usuarios.eaaam.local. Mantén deshabilitado el autorregistro público en Firebase Console.'
    );
  }
  if (rules.includes("'debeCambiarPassword'")) {
    record(
      'Límite SPA: debeCambiarPassword',
      'WARN',
      'El usuario puede actualizar debeCambiarPassword desde cliente tras updatePassword(). La verificación estricta requiere backend o Cloud Functions.'
    );
  }
}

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
    hasRulesTestingPkg ? 'PASS' : 'WARN',
    hasRulesTestingPkg
      ? 'Instalada en package.json.'
      : 'No instalada. Para ejecutar pruebas en emulador instala: npm install -D @firebase/rules-unit-testing'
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
    : 'Java no está instalado en este entorno. Instala JDK 17+ (o 21+) y ejecuta: npm run test:rules'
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
