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
  writeBatch,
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
          adminEmail: 'admin.primario@example.com',
          createdAt: NOW_ISO,
        });
        await setDoc(doc(db, 'config_sistema', 'registro_publico'), {
          allowSelfRegistration: false,
          requireAdminApproval: true,
          sessionTimeoutMinutes: 60,
          supportContact: 'Soporte TI',
          updatedAt: NOW_ISO,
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
          permisosPorDefecto: {
            generales: 'lectura',
            control_combustible: 'escritura',
            distribuciones: 'escritura',
          },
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
            email: 'admin.primario@example.com',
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
          adminEmail: 'admin.primario@example.com',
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
          email: 'admin.primario@example.com',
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
        .authenticatedContext('admin_uid', { email: 'admin.primario@example.com', email_verified: true })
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
        .authenticatedContext('admin_uid', { email: 'admin.primario@example.com', email_verified: true })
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

    await runCase('Fase 2: Herencia hasModuleWrite, bloqueo debeCambiarPassword y control de autorregistro', async () => {
      await seedBase();

      // 1. Operador hereda escritura en 'distribuciones' desde roles_sistema/operador si no está en permisosModulos
      const opDb = testEnv
        .authenticatedContext('operador_uid', { email: 'operador@example.com', email_verified: true })
        .firestore();
      await assertSucceeds(
        setDoc(doc(opDb, 'otros_abastecimientos', 'abast_1'), {
          id: 'abast_1',
          fecha: '2026-12-22',
          combustibleId: 'diesel_1',
          procedimiento: 'Cupo directo',
          documento: 'VALE-01',
          destino: 'Planta',
          litros: 50,
          precioAplicado: 150,
          importeCup: 7500,
          observaciones: '',
          createdAt: NOW_ISO,
          createdBy: 'Operador',
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );

      // 2. Cuenta password sin perfil ni email_verified no pasa isSignedInAndVerified
      const orphanPwdDb = testEnv
        .authenticatedContext('orphan_pwd', {
          email: 'orphan@usuarios.eaaam.local',
          email_verified: false,
          firebase: { sign_in_provider: 'password' },
        })
        .firestore();
      await assertFails(getDoc(doc(orphanPwdDb, 'config_sistema', 'bootstrap')));
      await assertFails(getDocs(collection(orphanPwdDb, 'combustibles')));

      // 3. Usuario con debeCambiarPassword: true queda bloqueado en negocio hasta actualizarla
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(
          doc(db, 'perfiles_usuario', 'temp_pwd_uid'),
          makeValidProfile({
            id: 'temp_pwd_uid',
            email: 'jperez@usuarios.eaaam.local',
            username: 'jperez',
            authMethod: 'password',
            rol: 'operador',
            estado: 'activo',
            debeCambiarPassword: true,
            permisosModulos: { generales: 'escritura' },
          })
        );
      });
      const tempPwdDb = testEnv
        .authenticatedContext('temp_pwd_uid', {
          email: 'jperez@usuarios.eaaam.local',
          email_verified: false,
          firebase: { sign_in_provider: 'password' },
        })
        .firestore();
      await assertFails(getDocs(collection(tempPwdDb, 'combustibles')));
      await assertSucceeds(
        updateDoc(doc(tempPwdDb, 'perfiles_usuario', 'temp_pwd_uid'), {
          debeCambiarPassword: false,
          actualizadoEn: NOW_ISO,
        })
      );
      await assertSucceeds(getDocs(collection(tempPwdDb, 'combustibles')));

      // 4. Autorregistro password bloqueado si registro_publico.allowSelfRegistration == false
      const selfPwdDb = testEnv
        .authenticatedContext('self_pwd_uid', {
          email: 'nuevo@empresa.cu',
          email_verified: true,
          firebase: { sign_in_provider: 'password' },
        })
        .firestore();
      await assertFails(
        setDoc(
          doc(selfPwdDb, 'perfiles_usuario', 'self_pwd_uid'),
          makeValidProfile({
            id: 'self_pwd_uid',
            email: 'nuevo@empresa.cu',
            authMethod: 'password',
            rol: 'pendiente',
            estado: 'pendiente',
            permisosModulos: {},
            autorizadoPor: null,
            autorizadoEn: null,
          })
        )
      );
    });

    await runCase('Fase 2: Bootstrap atómico sin correo fijo para primer administrador verificado', async () => {
      const firstAdminDb = testEnv
        .authenticatedContext('first_uid', { email: 'primer.admin@empresa.cu', email_verified: true })
        .firestore();

      // Sin crear /config_sistema/bootstrap en el mismo lote, crear perfil administrador falla
      await assertFails(
        setDoc(
          doc(firstAdminDb, 'perfiles_usuario', 'first_uid'),
          makeValidProfile({
            id: 'first_uid',
            email: 'primer.admin@empresa.cu',
            rol: 'administrador',
            estado: 'activo',
          })
        )
      );

      // Lote atómico que crea perfiles_usuario/{uid} + config_sistema/bootstrap sí se permite una sola vez
      const batch = writeBatch(firstAdminDb);
      batch.set(
        doc(firstAdminDb, 'perfiles_usuario', 'first_uid'),
        makeValidProfile({
          id: 'first_uid',
          email: 'primer.admin@empresa.cu',
          rol: 'administrador',
          estado: 'activo',
        })
      );
      batch.set(doc(firstAdminDb, 'config_sistema', 'bootstrap'), {
        adminUid: 'first_uid',
        adminEmail: 'primer.admin@empresa.cu',
        createdAt: NOW_ISO,
      });
      await assertSucceeds(batch.commit());

      // Un segundo usuario ya no puede reclamar bootstrap
      const secondDb = testEnv
        .authenticatedContext('second_uid', { email: 'segundo@empresa.cu', email_verified: true })
        .firestore();
      await assertFails(
        setDoc(doc(secondDb, 'config_sistema', 'bootstrap'), {
          adminUid: 'second_uid',
          adminEmail: 'segundo@empresa.cu',
          createdAt: NOW_ISO,
        })
      );
    });

    await runCase('Fase 3: Candado de período Modelo 5073 bloquea edición/borrado a operadores pero permite admin', async () => {
      await seedBase();
      const opDb = testEnv
        .authenticatedContext('operador_uid', { email: 'operador@example.com', email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext('admin_uid', { email: 'admin.primario@example.com', email_verified: true })
        .firestore();

      const entregaRefOp = doc(opDb, 'modelo_5073_entregas', '2026-01');
      await assertSucceeds(
        setDoc(entregaRefOp, {
          id: '2026-01',
          year: 2026,
          month: 1,
          fechaEntrega: '2026-02-05',
          saldoAnteriorGasolinaMilesL: 1.5,
          cerrado: true,
          cerradoEn: NOW_ISO,
          cerradoPor: 'Operador',
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );

      // Una vez cerrado: true, el operador no puede editar ni eliminar
      await assertFails(
        updateDoc(entregaRefOp, {
          fechaEntrega: '2026-02-06',
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );
      await assertFails(deleteDoc(entregaRefOp));

      // Administrador sí puede reabrir o ajustar
      await assertSucceeds(
        updateDoc(doc(adminDb, 'modelo_5073_entregas', '2026-01'), {
          cerrado: false,
          cerradoEn: '',
          cerradoPor: '',
          updatedAt: NOW_ISO,
          updatedBy: 'Admin',
        })
      );
    });

    await runCase('Fase 3: Auditoría es inmutable (sin update/delete), ligada al UID actor y legible solo por admin', async () => {
      await seedBase();
      const opDb = testEnv
        .authenticatedContext('operador_uid', { email: 'operador@example.com', email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext('admin_uid', { email: 'admin.primario@example.com', email_verified: true })
        .firestore();

      // Operador no puede suplantar actorUid
      await assertFails(
        setDoc(doc(opDb, 'auditoria_eventos', 'aud_fake'), {
          id: 'aud_fake',
          createdAt: NOW_ISO,
          actorUid: 'admin_uid',
          actorName: 'Admin',
          actorFirstName: 'Admin',
          module: 'control_combustible',
          entity: 'movimientos_combustible',
          recordId: 'mov_1',
          action: 'CREAR',
          summary: 'Suplantación',
          sensitive: false,
        })
      );

      // Creación válida con su propio actorUid
      await assertSucceeds(
        setDoc(doc(opDb, 'auditoria_eventos', 'aud_ok'), {
          id: 'aud_ok',
          createdAt: NOW_ISO,
          actorUid: 'operador_uid',
          actorName: 'Operador',
          actorFirstName: 'Operador',
          module: 'control_combustible',
          entity: 'movimientos_combustible',
          recordId: 'mov_1',
          action: 'CREAR',
          summary: 'Registro válido',
          sensitive: false,
        })
      );

      // Lectura/listado denegado a operador, permitido a admin
      await assertFails(getDoc(doc(opDb, 'auditoria_eventos', 'aud_ok')));
      await assertFails(getDocs(collection(opDb, 'auditoria_eventos')));
      await assertSucceeds(getDoc(doc(adminDb, 'auditoria_eventos', 'aud_ok')));

      // Update y delete denegados incluso al administrador
      await assertFails(
        updateDoc(doc(adminDb, 'auditoria_eventos', 'aud_ok'), { summary: 'Alterado' })
      );
      await assertFails(deleteDoc(doc(adminDb, 'auditoria_eventos', 'aud_ok')));
    });

    await runCase('Fase 3: Plan eléctrico por servicio exige existencia del plan mensual padre', async () => {
      await seedBase();
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await updateDoc(doc(ctx.firestore(), 'perfiles_usuario', 'operador_uid'), {
          permisosModulos: {
            generales: 'lectura',
            control_combustible: 'escritura',
            electricidad: 'escritura',
          },
        });
      });

      const opDb = testEnv
        .authenticatedContext('operador_uid', { email: 'operador@example.com', email_verified: true })
        .firestore();

      // Sin plan mensual padre -> falla
      await assertFails(
        setDoc(doc(opDb, 'electricidad_planes_servicios', 'eplansvc-2026-02-svc1'), {
          id: 'eplansvc-2026-02-svc1',
          planMensualId: 'eplan-2026-02',
          servicioId: 'svc_1',
          year: 2026,
          month: 2,
          planDia: 1000,
          planPico: 200,
          planTotal: 1200,
          observaciones: '',
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );

      // En lote atómico junto al plan mensual padre -> éxito (existsAfter)
      const batch = writeBatch(opDb);
      batch.set(doc(opDb, 'electricidad_planes_mensuales', 'eplan-2026-02'), {
        id: 'eplan-2026-02',
        year: 2026,
        month: 2,
        planMensualAsignado: 1200,
        organismo: 'INRH',
        observaciones: '',
        createdAt: NOW_ISO,
        createdBy: 'Operador',
        updatedAt: NOW_ISO,
        updatedBy: 'Operador',
      });
      batch.set(doc(opDb, 'electricidad_planes_servicios', 'eplansvc-2026-02-svc1'), {
        id: 'eplansvc-2026-02-svc1',
        planMensualId: 'eplan-2026-02',
        servicioId: 'svc_1',
        year: 2026,
        month: 2,
        planDia: 1000,
        planPico: 200,
        planTotal: 1200,
        observaciones: '',
        updatedAt: NOW_ISO,
        updatedBy: 'Operador',
      });
      await assertSucceeds(batch.commit());
    });

    await runCase('Fase 4: Solo administradores pueden cerrar/reabrir periodos_cerrados y nunca se pueden eliminar', async () => {
      await seedBase();
      const opDb = testEnv
        .authenticatedContext('operador_uid', { email: 'operador@example.com', email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext('admin_uid', { email: 'admin.primario@example.com', email_verified: true })
        .firestore();

      const periodRefOp = doc(opDb, 'periodos_cerrados', '2026-12');
      const periodRefAdmin = doc(adminDb, 'periodos_cerrados', '2026-12');

      const lockPayload = {
        id: '2026-12',
        year: 2026,
        month: 12,
        cerrado: true,
        motivo: 'Cierre diciembre',
        modulosBloqueados: ['control_combustible'],
        cerradoPor: 'Admin',
        cerradoPorUid: 'admin_uid',
        cerradoEn: NOW_ISO,
        reabiertoPor: null,
        reabiertoEn: null,
        updatedAt: NOW_ISO,
        updatedBy: 'Admin',
      };

      // Operador no puede crear ni cerrar períodos
      await assertFails(setDoc(periodRefOp, lockPayload));

      // Administrador sí puede cerrar el período
      await assertSucceeds(setDoc(periodRefAdmin, lockPayload));

      // Operador tampoco puede reabrir ni leer/borrar indebidamente (solo lectura sí, write/delete no)
      await assertSucceeds(getDoc(periodRefOp));
      await assertFails(
        updateDoc(periodRefOp, {
          cerrado: false,
          reabiertoPor: 'Operador',
          reabiertoEn: NOW_ISO,
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );

      // Ni siquiera el administrador puede borrar un registro de cierre contable
      await assertFails(deleteDoc(periodRefAdmin));

      // Administrador sí puede reabrirlo
      await assertSucceeds(
        updateDoc(periodRefAdmin, {
          cerrado: false,
          motivo: 'Reapertura autorizada',
          reabiertoPor: 'Admin',
          reabiertoEn: NOW_ISO,
          updatedAt: NOW_ISO,
          updatedBy: 'Admin',
        })
      );
    });

    await runCase('Fase 4: Período cerrado bloquea creación, edición, traslado de fecha y borrado operativo hasta su reapertura', async () => {
      await seedBase();
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await updateDoc(doc(db, 'perfiles_usuario', 'operador_uid'), {
          permisosModulos: {
            generales: 'lectura',
            control_combustible: 'escritura',
            electricidad: 'escritura',
          },
        });
        // Sembrar un movimiento previo en diciembre 2026 antes del cierre
        await setDoc(doc(db, 'movimientos_combustible', 'mov_dec'), {
          id: 'mov_dec',
          fecha: '2026-12-10',
          createdAt: NOW_ISO,
          tarjetaId: 'tar_1',
          combustibleId: 'diesel_1',
          numeroComprobante: 'C-100',
          tipoOperacion: 'Carga',
          litros: 50,
          precioAplicado: 150,
          importeCup: 7500,
          observaciones: '',
        });
        // Cerrar 2026-12 únicamente para control_combustible
        await setDoc(doc(db, 'periodos_cerrados', '2026-12'), {
          id: '2026-12',
          year: 2026,
          month: 12,
          cerrado: true,
          motivo: 'Conciliación cerrada',
          modulosBloqueados: ['control_combustible'],
          cerradoPor: 'Admin',
          cerradoPorUid: 'admin_uid',
          cerradoEn: NOW_ISO,
          reabiertoPor: null,
          reabiertoEn: null,
          updatedAt: NOW_ISO,
          updatedBy: 'Admin',
        });
      });

      const opDb = testEnv
        .authenticatedContext('operador_uid', { email: 'operador@example.com', email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext('admin_uid', { email: 'admin.primario@example.com', email_verified: true })
        .firestore();

      // Crear movimiento en 2026-12 bloqueado tanto para operador como para admin
      await assertFails(
        setDoc(doc(opDb, 'movimientos_combustible', 'mov_new_dec'), {
          id: 'mov_new_dec',
          fecha: '2026-12-15',
          createdAt: NOW_ISO,
          tarjetaId: 'tar_1',
          combustibleId: 'diesel_1',
          numeroComprobante: 'C-101',
          tipoOperacion: 'Carga',
          litros: 20,
          precioAplicado: 150,
          importeCup: 3000,
          observaciones: '',
        })
      );
      await assertFails(
        setDoc(doc(adminDb, 'movimientos_combustible', 'mov_new_dec_adm'), {
          id: 'mov_new_dec_adm',
          fecha: '2026-12-15',
          createdAt: NOW_ISO,
          tarjetaId: 'tar_1',
          combustibleId: 'diesel_1',
          numeroComprobante: 'C-102',
          tipoOperacion: 'Carga',
          litros: 20,
          precioAplicado: 150,
          importeCup: 3000,
          observaciones: '',
        })
      );

      // Editar, trasladar fecha a noviembre o eliminar movimiento de 2026-12 está bloqueado
      await assertFails(
        updateDoc(doc(adminDb, 'movimientos_combustible', 'mov_dec'), { litros: 60 })
      );
      await assertFails(
        updateDoc(doc(adminDb, 'movimientos_combustible', 'mov_dec'), { fecha: '2026-11-28' })
      );
      await assertFails(deleteDoc(doc(adminDb, 'movimientos_combustible', 'mov_dec')));

      // Módulo no incluido en modulosBloqueados (electricidad) sigue operando normalmente en 2026-12
      await assertSucceeds(
        setDoc(doc(opDb, 'autolecturas_electricas', 'auto_dec'), {
          id: 'auto_dec',
          servicioId: 'svc_1',
          fecha: '2026-12-15',
          createdAt: NOW_ISO,
          lecturaPico: 100,
          lecturaDia: 200,
          lecturaMadrugada: 50,
          lecturaReactivo: 10,
          observaciones: '',
        })
      );

      // Al reabrir 2026-12, vuelven a permitirse escrituras en movimientos_combustible
      await assertSucceeds(
        updateDoc(doc(adminDb, 'periodos_cerrados', '2026-12'), {
          cerrado: false,
          reabiertoPor: 'Admin',
          reabiertoEn: NOW_ISO,
          updatedAt: NOW_ISO,
          updatedBy: 'Admin',
        })
      );
      await assertSucceeds(
        updateDoc(doc(opDb, 'movimientos_combustible', 'mov_dec'), { litros: 55 })
      );
    });

    await runCase('Operaciones: validación 0..24 h, RBAC y bloqueo por período cerrado en operaciones_bombeo_diario', async () => {
      await seedBase();
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await updateDoc(doc(db, 'perfiles_usuario', 'operador_uid'), {
          permisosModulos: {
            generales: 'lectura',
            operaciones: 'escritura',
          },
        });
        await setDoc(doc(db, 'periodos_cerrados', '2026-11'), {
          id: '2026-11',
          year: 2026,
          month: 11,
          cerrado: true,
          motivo: 'Cierre operaciones noviembre',
          modulosBloqueados: ['operaciones'],
          cerradoPor: 'Admin',
          cerradoPorUid: 'admin_uid',
          cerradoEn: NOW_ISO,
          reabiertoPor: null,
          reabiertoEn: null,
          updatedAt: NOW_ISO,
          updatedBy: 'Admin',
        });
      });

      const opDb = testEnv
        .authenticatedContext('operador_uid', { email: 'operador@example.com', email_verified: true })
        .firestore();
      const lectorDb = testEnv
        .authenticatedContext('lector_uid', { email: 'lector@example.com', email_verified: true })
        .firestore();

      // Registro válido en período abierto (0..24)
      await assertSucceeds(
        setDoc(doc(opDb, 'operaciones_bombeo_diario', 'opb_ok'), {
          id: 'opb_ok',
          servicioId: 'svc_b1',
          fecha: '2026-12-05',
          horasBombeo: 18.5,
          observaciones: 'Operación normal',
          createdAt: NOW_ISO,
          createdBy: 'Operador',
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );

      // Horas fuera de rango (> 24) denegadas
      await assertFails(
        setDoc(doc(opDb, 'operaciones_bombeo_diario', 'opb_bad'), {
          id: 'opb_bad',
          servicioId: 'svc_b1',
          fecha: '2026-12-06',
          horasBombeo: 25,
          observaciones: '',
          createdAt: NOW_ISO,
        })
      );

      // Lector no puede escribir
      await assertFails(
        setDoc(doc(lectorDb, 'operaciones_bombeo_diario', 'opb_lec'), {
          id: 'opb_lec',
          servicioId: 'svc_b1',
          fecha: '2026-12-06',
          horasBombeo: 8,
          observaciones: '',
          createdAt: NOW_ISO,
        })
      );

      // Período cerrado para operaciones bloquea creación
      await assertFails(
        setDoc(doc(opDb, 'operaciones_bombeo_diario', 'opb_locked'), {
          id: 'opb_locked',
          servicioId: 'svc_b1',
          fecha: '2026-11-10',
          horasBombeo: 12,
          observaciones: '',
          createdAt: NOW_ISO,
        })
      );
    });

    await runCase('Operaciones: configuración técnica de bombas valida rangos, preserva histórico y restringe delete a admin', async () => {
      await seedBase();
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await updateDoc(doc(ctx.firestore(), 'perfiles_usuario', 'operador_uid'), {
          permisosModulos: {
            generales: 'lectura',
            operaciones: 'escritura',
          },
        });
      });

      const opDb = testEnv
        .authenticatedContext('operador_uid', { email: 'operador@example.com', email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext('admin_uid', { email: 'admin.primario@example.com', email_verified: true })
        .firestore();

      const h1 = {
        id: 'efh_1',
        fecha: '2026-01-01',
        eficienciaAnteriorPct: null,
        eficienciaNuevaPct: 90,
        potenciaKwAnterior: null,
        potenciaKwNueva: 75,
        motivo: 'Alta inicial',
        changedAt: NOW_ISO,
        changedBy: 'Operador',
      };
      const h2 = {
        id: 'efh_2',
        fecha: '2026-06-01',
        eficienciaAnteriorPct: 90,
        eficienciaNuevaPct: 86.5,
        potenciaKwAnterior: 75,
        potenciaKwNueva: 75,
        motivo: 'Rebobinado',
        changedAt: NOW_ISO,
        changedBy: 'Operador',
      };

      // Creación válida
      await assertSucceeds(
        setDoc(doc(opDb, 'operaciones_estaciones_config', 'svc_b1'), {
          id: 'svc_b1',
          servicioId: 'svc_b1',
          potenciaKw: 75,
          eficienciaMotorPct: 90,
          fechaEficiencia: '2026-01-01',
          historialEficiencia: [h1],
          observaciones: '',
          createdAt: NOW_ISO,
          createdBy: 'Operador',
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );

      // Eficiencia > 100 % denegada
      await assertFails(
        setDoc(doc(opDb, 'operaciones_estaciones_config', 'svc_b2'), {
          id: 'svc_b2',
          servicioId: 'svc_b2',
          potenciaKw: 50,
          eficienciaMotorPct: 120,
          fechaEficiencia: '2026-01-01',
          historialEficiencia: [h1],
          observaciones: '',
          createdAt: NOW_ISO,
          createdBy: 'Operador',
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );

      // Operador puede anexar un nuevo registro al histórico
      await assertSucceeds(
        updateDoc(doc(opDb, 'operaciones_estaciones_config', 'svc_b1'), {
          eficienciaMotorPct: 86.5,
          fechaEficiencia: '2026-06-01',
          historialEficiencia: [h1, h2],
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );

      // Operador NO puede recortar ni borrar el histórico ni eliminar la configuración
      await assertFails(
        updateDoc(doc(opDb, 'operaciones_estaciones_config', 'svc_b1'), {
          historialEficiencia: [h2],
          updatedAt: NOW_ISO,
          updatedBy: 'Operador',
        })
      );
      await assertFails(deleteDoc(doc(opDb, 'operaciones_estaciones_config', 'svc_b1')));

      // Administrador sí puede eliminar
      await assertSucceeds(deleteDoc(doc(adminDb, 'operaciones_estaciones_config', 'svc_b1')));
    });

    assert.equal(passed, 15);
    console.log(`\nTotal de pruebas aprobadas en emulador: ${passed}\n`);
  } finally {
    await testEnv.cleanup();
  }
}

runTests().catch((err) => {
  console.error('Fallo al ejecutar pruebas de reglas:', err instanceof Error ? err.message : err);
  process.exit(1);
});
