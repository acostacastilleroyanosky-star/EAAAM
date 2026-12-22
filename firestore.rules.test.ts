/**
 * Suite de pruebas de reglas de Firestore usando el emulador local.
 *
 * Requisitos para ejecutarla:
 * 1. Java JDK 17+ (o 21+) instalado en el PATH (`java -version`).
 * 2. Dependencia de pruebas: `npm install -D @firebase/rules-unit-testing`.
 * 3. Comando de ejecución: `npm run test:rules`
 *    (equivalente a: `firebase emulators:exec --only firestore "tsx firestore.rules.test.ts"`).
 *
 * Nota: No modifica ni despliega reglas a producción; opera únicamente contra el emulador local.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  collection,
  type Firestore,
} from 'firebase/firestore';

interface TestContext {
  firestore(): Firestore;
}

interface RulesTestEnvironment {
  withSecurityRulesDisabled(fn: (context: TestContext) => Promise<void>): Promise<void>;
  authenticatedContext(uid: string, tokenOptions?: Record<string, unknown>): TestContext;
  unauthenticatedContext(): TestContext;
  clearFirestore(): Promise<void>;
  cleanup(): Promise<void>;
}

interface RulesUnitTestingModule {
  initializeTestEnvironment(options: {
    projectId: string;
    firestore: { rules: string; host: string; port: number };
  }): Promise<RulesTestEnvironment>;
  assertFails<T>(pr: Promise<T>): Promise<unknown>;
  assertSucceeds<T>(pr: Promise<T>): Promise<T>;
}

async function loadRulesTesting(): Promise<RulesUnitTestingModule> {
  const pkgName = '@firebase/rules-unit-testing';
  try {
    return (await import(/* @vite-ignore */ pkgName)) as unknown as RulesUnitTestingModule;
  } catch {
    throw new Error(
      'Falta @firebase/rules-unit-testing. Instálalo con: npm install -D @firebase/rules-unit-testing'
    );
  }
}

const NOW_ISO = '2026-12-22T00:00:00.000Z';

function makeValidProfile(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user_1',
    email: 'user1@example.com',
    username: null,
    authMethod: 'google',
    nombreCompleto: 'Usuario Prueba',
    rol: 'consultor',
    estado: 'activo',
    permisosModulos: {
      dashboard: 'lectura',
      generales: 'lectura',
      control_combustible: 'lectura',
      distribuciones: 'lectura',
      electricidad: 'lectura',
      grupo_electrogeno: 'lectura',
      reportes: 'lectura',
    },
    observaciones: '',
    autorizadoPor: 'admin_uid',
    autorizadoEn: NOW_ISO,
    debeCambiarPassword: false,
    creadoEn: NOW_ISO,
    actualizadoEn: NOW_ISO,
    ...overrides,
  };
}

function makeValidCombustible(id = 'diesel_1') {
  return {
    id,
    nombre: 'Diésel Regular',
    precioPorLitro: 150,
    fechaVigencia: '2026-01-01',
    estado: 'Vigente',
    observaciones: 'Payload válido de prueba',
  };
}

function makeValidArea(id = 'area_prueba') {
  return {
    id,
    codigo: '',
    nombre: 'Operaciones',
    descripcion: '',
    estado: 'Activa',
  };
}

function makeValidPresence(id: string) {
  return {
    id,
    displayName: 'Usuario Prueba',
    roleLabel: 'Operador',
    moduleId: 'generales',
    submoduleId: 'areas',
    canWrite: true,
    active: true,
    enteredMenuAt: NOW_ISO,
    lastSeenAt: NOW_ISO,
  };
}

async function runTests() {
  const { initializeTestEnvironment, assertFails, assertSucceeds } = await loadRulesTesting();
  const rulesPath = path.join(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  const testEnv = await initializeTestEnvironment({
    projectId: 'jumping-watch-0wpgt',
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });

  let passed = 0;
  const runCase = async (name: string, fn: () => Promise<void>) => {
    await testEnv.clearFirestore();
    await fn();
    passed += 1;
    console.log(`[PASS] ${name}`);
  };

  try {
    const seedBase = async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, 'config_sistema', 'bootstrap'), {
          adminUid: 'admin_uid',
          adminEmail: 'yanoskyacosta@gmail.com',
          createdAt: NOW_ISO,
        });
        await setDoc(doc(db, 'roles_sistema', 'administrador'), {
          codigo: 'administrador',
          nombre: 'Administrador',
          descripcion: 'Acceso total',
          nivelBase: 'administrador',
          permisosPorDefecto: { generales: 'escritura', control_combustible: 'escritura' },
          esSistema: true,
          creadoEn: NOW_ISO,
          actualizadoEn: NOW_ISO,
        });
        await setDoc(doc(db, 'roles_sistema', 'operador'), {
          codigo: 'operador',
          nombre: 'Operador',
          descripcion: 'Operación diaria',
          nivelBase: 'operador',
          permisosPorDefecto: { generales: 'lectura', control_combustible: 'escritura' },
          esSistema: true,
          creadoEn: NOW_ISO,
          actualizadoEn: NOW_ISO,
        });
        await setDoc(doc(db, 'roles_sistema', 'consultor'), {
          codigo: 'consultor',
          nombre: 'Consultor',
          descripcion: 'Solo lectura',
          nivelBase: 'consultor',
          permisosPorDefecto: { generales: 'lectura', control_combustible: 'lectura' },
          esSistema: true,
          creadoEn: NOW_ISO,
          actualizadoEn: NOW_ISO,
        });
        await setDoc(doc(db, 'roles_sistema', 'pendiente_custom'), {
          codigo: 'pendiente_custom',
          nombre: 'Rol pendiente',
          descripcion: 'No debe conceder acceso',
          nivelBase: 'pendiente',
          permisosPorDefecto: { generales: 'lectura' },
          esSistema: false,
          creadoEn: NOW_ISO,
          actualizadoEn: NOW_ISO,
        });

        await setDoc(
          doc(db, 'perfiles_usuario', 'admin_uid'),
          makeValidProfile({
            id: 'admin_uid',
            email: 'yanoskyacosta@gmail.com',
            rol: 'administrador',
            estado: 'activo',
            permisosModulos: {
              generales: 'escritura',
              control_combustible: 'escritura',
              distribuciones: 'escritura',
              electricidad: 'escritura',
              grupo_electrogeno: 'escritura',
              reportes: 'lectura',
              dashboard: 'lectura',
            },
          })
        );
        await setDoc(
          doc(db, 'perfiles_usuario', 'operador_uid'),
          makeValidProfile({
            id: 'operador_uid',
            email: 'operador@example.com',
            rol: 'operador',
            estado: 'activo',
            permisosModulos: {
              generales: 'lectura',
              control_combustible: 'escritura',
              electricidad: 'ninguno',
            },
          })
        );
        await setDoc(
          doc(db, 'perfiles_usuario', 'lector_uid'),
          makeValidProfile({
            id: 'lector_uid',
            email: 'lector@example.com',
            rol: 'consultor',
            estado: 'activo',
          })
        );
        await setDoc(
          doc(db, 'perfiles_usuario', 'bloqueado_uid'),
          makeValidProfile({
            id: 'bloqueado_uid',
            email: 'bloqueado@example.com',
            rol: 'operador',
            estado: 'bloqueado',
            permisosModulos: { generales: 'escritura' },
          })
        );
        await setDoc(
          doc(db, 'perfiles_usuario', 'pendiente_uid'),
          makeValidProfile({
            id: 'pendiente_uid',
            email: 'pendiente@example.com',
            rol: 'pendiente',
            estado: 'pendiente',
            permisosModulos: {},
          })
        );
        await setDoc(
          doc(db, 'perfiles_usuario', 'custom_pending_uid'),
          makeValidProfile({
            id: 'custom_pending_uid',
            email: 'custom@example.com',
            rol: 'pendiente_custom',
            estado: 'activo',
            permisosModulos: {},
          })
        );

        await setDoc(doc(db, 'combustibles', 'diesel_1'), makeValidCombustible('diesel_1'));
        await setDoc(doc(db, 'areas', 'area_1'), makeValidArea('area_1'));
        await setDoc(doc(db, 'config_sistema', 'interno'), {
          adminUid: 'admin_uid',
          adminEmail: 'yanoskyacosta@gmail.com',
          createdAt: NOW_ISO,
        });
      });
    };

    await runCase('Anónimo denegado en lectura, listado y escritura de colecciones privadas', async () => {
      await seedBase();
      const anonDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(anonDb, 'combustibles', 'diesel_1')));
      await assertFails(getDocs(collection(anonDb, 'combustibles')));
      await assertFails(getDoc(doc(anonDb, 'perfiles_usuario', 'admin_uid')));
      await assertFails(getDocs(collection(anonDb, 'perfiles_usuario')));
      await assertFails(getDoc(doc(anonDb, 'config_sistema', 'bootstrap')));
      await assertFails(getDoc(doc(anonDb, 'test', 'connection')));
      await assertFails(setDoc(doc(anonDb, 'areas', 'area_anon'), makeValidArea('area_anon')));
    });

    await runCase('Usuario bloqueado o pendiente denegado en negocio y listado de perfiles', async () => {
      await seedBase();
      const blockedDb = testEnv
        .authenticatedContext('bloqueado_uid', { email: 'bloqueado@example.com', email_verified: true })
        .firestore();
      const pendingDb = testEnv
        .authenticatedContext('pendiente_uid', { email: 'pendiente@example.com', email_verified: true })
        .firestore();
      const customPendingDb = testEnv
        .authenticatedContext('custom_pending_uid', { email: 'custom@example.com', email_verified: true })
        .firestore();

      await assertFails(getDocs(collection(blockedDb, 'combustibles')));
      await assertFails(setDoc(doc(blockedDb, 'areas', 'area_b'), makeValidArea('area_b')));
      await assertFails(getDocs(collection(pendingDb, 'combustibles')));
      await assertFails(getDocs(collection(pendingDb, 'perfiles_usuario')));
      await assertFails(getDocs(collection(customPendingDb, 'combustibles')));
    });

    await runCase('Consultor (Lector) lee módulos autorizados pero no puede escribir', async () => {
      await seedBase();
      const lectorDb = testEnv
        .authenticatedContext('lector_uid', { email: 'lector@example.com', email_verified: true })
        .firestore();

      await assertSucceeds(getDoc(doc(lectorDb, 'combustibles', 'diesel_1')));
      await assertSucceeds(getDocs(collection(lectorDb, 'combustibles')));
      await assertFails(setDoc(doc(lectorDb, 'areas', 'area_lec'), makeValidArea('area_lec')));
      await assertFails(updateDoc(doc(lectorDb, 'combustibles', 'diesel_1'), { nombre: 'Alterado' }));
      await assertFails(deleteDoc(doc(lectorDb, 'combustibles', 'diesel_1')));
    });

    await runCase('Operador respeta permisos por módulo y no administra roles/usuarios', async () => {
      await seedBase();
      const opDb = testEnv
        .authenticatedContext('operador_uid', { email: 'operador@example.com', email_verified: true })
        .firestore();

      // Puede leer generales, pero no escribir en generales
      await assertSucceeds(getDocs(collection(opDb, 'areas')));
      await assertFails(setDoc(doc(opDb, 'areas', 'area_op'), makeValidArea('area_op')));

      // Puede escribir en módulo donde tiene 'escritura' (control_combustible)
      await assertSucceeds(
        setDoc(doc(opDb, 'movimientos_combustible', 'mov_1'), {
          id: 'mov_1',
          fecha: '2026-12-22',
          createdAt: NOW_ISO,
          tarjetaId: 'tar_1',
          vehiculoId: 'veh_1',
          choferId: 'cho_1',
          combustibleId: 'diesel_1',
          numeroComprobante: 'COMP-1',
          tipoOperacion: 'Carga',
          litros: 20,
          precioAplicado: 150,
          importeCup: 3000,
          observaciones: '',
        })
      );

      // No puede leer electricdad si tiene 'ninguno'
      await assertFails(getDocs(collection(opDb, 'autolecturas_electricas')));
      // No puede listar perfiles ni leer config interna
      await assertFails(getDocs(collection(opDb, 'perfiles_usuario')));
      await assertFails(getDoc(doc(opDb, 'config_sistema', 'interno')));
      // No puede modificar roles
      await assertFails(deleteDoc(doc(opDb, 'roles_sistema', 'consultor')));
    });

    await runCase('Bloqueo de escalación de privilegios, suplantación de correo y campos sombra', async () => {
      await seedBase();
      const lectorDb = testEnv
        .authenticatedContext('lector_uid', { email: 'lector@example.com', email_verified: true })
        .firestore();

      // Intento de auto-elevar rol y estado
      await assertFails(
        updateDoc(doc(lectorDb, 'perfiles_usuario', 'lector_uid'), {
          rol: 'administrador',
          actualizadoEn: NOW_ISO,
        })
      );
      await assertFails(
        updateDoc(doc(lectorDb, 'perfiles_usuario', 'lector_uid'), {
          permisosModulos: { generales: 'escritura' },
          actualizadoEn: NOW_ISO,
        })
      );
      // Intento de suplantar correo de otro usuario
      await assertFails(
        updateDoc(doc(lectorDb, 'perfiles_usuario', 'lector_uid'), {
          email: 'yanoskyacosta@gmail.com',
          actualizadoEn: NOW_ISO,
        })
      );
      // Actualización permitida del propio nombre
      await assertSucceeds(
        updateDoc(doc(lectorDb, 'perfiles_usuario', 'lector_uid'), {
          nombreCompleto: 'Lector Actualizado',
          actualizadoEn: NOW_ISO,
        })
      );
      // Intento de crear perfil admin con cuenta nueva después del bootstrap
      const newUserDb = testEnv
        .authenticatedContext('new_uid', { email: 'attacker@example.com', email_verified: true })
        .firestore();
      await assertFails(
        setDoc(
          doc(newUserDb, 'perfiles_usuario', 'new_uid'),
          makeValidProfile({
            id: 'new_uid',
            email: 'attacker@example.com',
            rol: 'administrador',
            estado: 'activo',
          })
        )
      );
      // Intento de crear área con campo sombra no autorizado
      const adminDb = testEnv
        .authenticatedContext('admin_uid', { email: 'yanoskyacosta@gmail.com', email_verified: true })
        .firestore();
      await assertFails(
        setDoc(doc(adminDb, 'areas', 'area_shadow'), {
          ...makeValidArea('area_shadow'),
          allowedEmails: ['attacker@example.com'],
        })
      );
      // ID inválido
      await assertFails(setDoc(doc(adminDb, 'areas', 'bad id!'), makeValidArea('bad id!')));
    });

    await runCase('Administrador opera correctamente y respeta inmutabilidad de bootstrap', async () => {
      await seedBase();
      const adminDb = testEnv
        .authenticatedContext('admin_uid', { email: 'yanoskyacosta@gmail.com', email_verified: true })
        .firestore();

      await assertSucceeds(setDoc(doc(adminDb, 'areas', 'area_admin'), makeValidArea('area_admin')));
      await assertSucceeds(getDoc(doc(adminDb, 'config_sistema', 'interno')));
      await assertSucceeds(getDocs(collection(adminDb, 'perfiles_usuario')));
      await assertSucceeds(setDoc(doc(adminDb, 'presencia_usuarios', 'admin_uid'), makeValidPresence('admin_uid')));
      // Bootstrap inmutable y admin no puede borrarse a sí mismo
      await assertFails(updateDoc(doc(adminDb, 'config_sistema', 'bootstrap'), { adminUid: 'otro' }));
      await assertFails(deleteDoc(doc(adminDb, 'config_sistema', 'bootstrap')));
      await assertFails(deleteDoc(doc(adminDb, 'perfiles_usuario', 'admin_uid')));
    });

    assert.equal(passed, 6);
    console.log(`\nTotal de pruebas aprobadas en emulador: ${passed}\n`);
  } finally {
    await testEnv.cleanup();
  }
}

runTests().catch((err) => {
  console.error('Fallo al ejecutar pruebas de reglas:', err instanceof Error ? err.message : err);
  process.exit(1);
});
