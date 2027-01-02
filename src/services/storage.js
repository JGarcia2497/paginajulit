import { sessionService } from './session.js';
import { firestoreService } from './firestoreService.js';
import { saveAssignmentTx, rescheduleAssignmentTx, cancelAssignmentTx, reactivateAssignmentTx, deleteAssignmentTx, sessionHasResultsError, saveResultTx, reviewResult } from './domainWrites.js';
import { isFuture, isPastGracePeriod, isWithinPeriod, toDateKey } from '../utils/dateUtils.js';
import { sessionKind } from '../utils/blockTypes.js';
import { buildMarkMap, effectiveMarks, linkedMarkId, marksFromTests, recordProposals } from '../utils/marks.js';
import { JUMP_TESTS } from '../utils/periodicTests.js';
import { normalizeCycle, appearanceExercises, occurrenceAt } from '../utils/cycles.js';
import { resolveTrackLoads } from '../utils/loadTracking';
import { rosterChanged, syncTeamsLater } from './teamSync.js';
import { normalizeTemplate } from '../utils/checkins.js';
import { normalizeTemplates } from '../utils/messages.js';
import { cleanForSave } from '../utils/assessments.js';
export const KEYS = {
  EXERCISES: 'fitcoach_exercises',
  // Catálogos Normalizados V4
  EX_CATEGORIES: 'fitcoach_ex_categories',
  EX_SUBCATEGORIES: 'fitcoach_ex_subcategories',
  EX_TYPES: 'fitcoach_ex_types',
  TEST_CATEGORIES: 'fitcoach_test_categories',

  CLIENTS: 'fitcoach_clients',
  WORKOUTS: 'fitcoach_workouts',
  WORKOUT_ASSIGNMENTS: 'fitcoach_workout_assignments',
  WORKOUT_RESULTS: 'fitcoach_workout_results', // Relacional V6
  PROGRAMS: 'fitcoach_programs',
  PROGRAM_WEEKS: 'fitcoach_program_weeks',
  PROGRAM_DAYS: 'fitcoach_program_days',
  PROGRAM_ASSIGNMENTS: 'fitcoach_program_assignments',
  // Grupos de clientes en dos niveles: grupo (Tolosa Eskubaloia, Otros...) y
  // subgrupo dentro de él (1ª Nacional, Kaska...; subgroup.categoryId = id
  // del grupo). Sirven para clasificar clientes y etiquetar entrenamientos.
  GROUPS: 'fitcoach_groups',
  SUBGROUPS: 'fitcoach_subgroups',
  ANAMNESIS: 'fitcoach_anamnesis',
  TEST_DEFINITIONS: 'fitcoach_test_definitions',
  TEST_RESULTS: 'fitcoach_test_results',
  SPORTS: 'fitcoach_sports',
  TEAMS: 'fitcoach_teams',
  PRIVATE_NOTES: 'fitcoach_private_notes',
  CHANGE_HISTORY: 'fitcoach_change_history'
};



const getCollection = async (coll) => {
  const orgId = sessionService.getOrgId();
  if (!orgId) return [];
  return firestoreService.getDocumentsByQuery(coll, [
    { field: 'orgId', op: '==', value: orgId }
  ]);
};

// Datos sensibles de un deportista (anamnesis, tests, notas privadas): el
// clientId tiene que ir en la consulta, igual que en getExerciseAnalytics.
// firestore.rules solo deja leer estos documentos al entrenador del cliente,
// al owner o al propio deportista, y Firestore rechaza entera cualquier
// consulta que pudiera devolver documentos de otros clientes.
const getClientCollection = async (coll, clientId) => {
  const orgId = sessionService.getOrgId();
  if (!orgId || clientId === null || clientId === undefined || clientId === '') return [];
  return firestoreService.getDocumentsByQuery(coll, [
    { field: 'orgId', op: '==', value: orgId },
    { field: 'clientId', op: '==', value: String(clientId) }
  ]);
};

// Documentos de la organización con un campo de fecha entre from y to
// (cadenas comparables: 'AAAA-MM-DD' o ISO). El filtro va en la consulta,
// así que solo baja ese tramo, no la colección entera. Necesita el índice
// compuesto (orgId, campo) de firestore.indexes.json; si todavía no está
// publicado, Firestore responde 'failed-precondition' y se repite la
// consulta solo por fecha (índice automático) filtrando la organización
// aquí, para que la pantalla funcione igual mientras tanto.
const getOrgDocsInRange = async (coll, field, from, to) => {
  const orgId = sessionService.getOrgId();
  if (!orgId) return [];
  const range = [
    { field, op: '>=', value: from },
    { field, op: '<=', value: to }
  ];
  try {
    return await firestoreService.getDocumentsByQuery(coll, [
      { field: 'orgId', op: '==', value: orgId },
      ...range
    ]);
  } catch (err) {
    if (err?.code !== 'failed-precondition') throw err;
    console.warn(`Falta el índice ${coll} (orgId, ${field}); se consulta solo por fecha.`);
    const docs = await firestoreService.getDocumentsByQuery(coll, range);
    return docs.filter(d => d.orgId === orgId);
  }
};

const addDays = (dateKey, n) => {
  const [y, m, d] = dateKey.split('-').map(Number);
  return toDateKey(new Date(y, m - 1, d + n));
};

const getCatalog = async (coll) => {
  return firestoreService.getDocumentsByQuery(coll, []);
};

export const FREE_SESSION_ACTIVITY_TYPES = [
  { id: 'fuerza', label: 'Fuerza / Musculación' },
  { id: 'cardio', label: 'Cardio / Aeróbico' },
  { id: 'movilidad', label: 'Movilidad / Flexibilidad' },
  { id: 'deporte', label: 'Deporte específico' },
  { id: 'otro', label: 'Otra actividad' }
];

// Memoria corta (segundos) de lecturas que se repiten al asignar muchas
// sesiones de golpe (Marcas de un cliente, ciclos): una asignación por
// cliente × día lanzaría las mismas consultas decenas de veces.
const memoCache = new Map();
let jumpTestsQueue = Promise.resolve(); // en fila, para no crear dos veces el mismo test
function memo(key, ttlMs, fn) {
  const hit = memoCache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.promise;
  const promise = fn().catch(err => { memoCache.delete(key); throw err; });
  memoCache.set(key, { at: Date.now(), promise });
  return promise;
}

// Tras cambiar una marca o un test, el 1RM guardado de memoria ya no vale.
function forgetMarks() {
  [...memoCache.keys()].filter(k => k.startsWith('marks:')).forEach(k => memoCache.delete(k));
}

// Helper para generar IDs únicos locales con fallback
export function generateUUID() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    try {
      return crypto.randomUUID();
    } catch (e) {
      // Fallback si falla en contextos no seguros
    }
  }
  return 'uuid-' + Math.random().toString(36).substring(2, 15) + '-' + Date.now().toString(36);
}

// Helper para quitar acentos
function stripAccents(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// Helper para interactuar con localStorage

export const initializeStorage = () => {
  // Inicialización migrada a Firestore y V12.
  // Ya no se utiliza localStorage.
  console.log("Storage initialized with Firebase backend.");
};

// Colección de Firestore de cada catálogo: el nombre de la clave en minúsculas
// (GROUPS -> 'groups'), salvo excepciones. Los subgrupos viven en
// 'workout_tags', una colección que firestore.rules ya permite y que no se
// usaba: así no hace falta publicar reglas nuevas para guardarlos.
const COLLECTION_OVERRIDES = {
  SUBGROUPS: 'workout_tags'
};

function collectionForKey(key) {
  const keyName = Object.keys(KEYS).find(k => KEYS[k] === key);
  if (!keyName) return null;
  return COLLECTION_OVERRIDES[keyName] || keyName.toLowerCase();
}

export const storage = {
  getEntities: async (key) => {
    const collectionName = collectionForKey(key);
    if (!collectionName) return [];
    return getCollection(collectionName);
  },

  saveEntity: async (key, entity) => {
    const orgId = sessionService.getOrgId();
    const collectionName = collectionForKey(key);

    let saved = { ...entity, orgId };

    if (saved.name) saved.name = saved.name.trim();

    if (!saved.id) {
      saved.id = generateUUID();
      saved.createdAt = new Date().toISOString();
    }
    saved.updatedAt = new Date().toISOString();

    await firestoreService.setDocument(collectionName, String(saved.id), saved);
    // Un subgrupo que cambia de grupo cambia quién está en cada equipo.
    if (key === KEYS.SUBGROUPS && entity.id) syncTeamsLater({});
    return saved;
  },

  deleteEntity: async (key, id) => {
    const collectionName = collectionForKey(key);
    await firestoreService.deleteDocument(collectionName, String(id));
    return true;
  },

  // EJERCICIOS
  getExercises: async () => {
    return await getCollection('exercises');
  },
  saveExercise: async (exercise) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) throw new Error('No active organization');

    let saved = { ...exercise, orgId };
    if (!saved.id) {
      saved.id = generateUUID();
      saved.status = 'active';
      saved.createdAt = new Date().toISOString();
    }
    saved.updatedAt = new Date().toISOString();

    await firestoreService.setDocument('exercises', String(saved.id), saved);
    return saved;
  },
  // Fase 10: activa o quita el seguimiento de cargas en varios ejercicios a
  // la vez (solo ese campo, el resto del ejercicio no se toca).
  setExercisesTrackLoads: async (ids, value) => {
    for (const id of ids || []) {
      await firestoreService.setDocument('exercises', String(id), { trackLoads: !!value, updatedAt: new Date().toISOString() });
    }
    return (ids || []).length;
  },
  // Fase 8: los ejercicios de antes no tienen `kind` (Fuerza o Cardio).
  // Cuentan como Fuerza al leerlos (ver utils/exerciseTypes.js) y, además,
  // se les escribe kind: 'strength' una sola vez, solo ese campo (merge):
  // el resto del ejercicio, incluido su `type`, no se toca.
  migrateExerciseKinds: async (exercises) => {
    const pending = (exercises || []).filter(ex => ex?.id && ex.kind !== 'strength' && ex.kind !== 'cardio');
    for (const ex of pending) {
      await firestoreService.setDocument('exercises', String(ex.id), { kind: 'strength' });
    }
    return pending.length;
  },
  deleteExercise: async (id) => {
    // Se permite borrar aunque esté en uso en entrenamientos planificados:
    // las plantillas solo guardan el exerciseId como referencia, así que un
    // bloque que lo use simplemente deja de poder resolver su nombre (cae al
    // "Ejercicio" genérico de reserva) en vez de bloquear el borrado. Las
    // sesiones ya asignadas o completadas no se ven afectadas porque
    // capturan su propio plannedSnapshot con el nombre en el momento de
    // asignarse.
    await firestoreService.deleteDocument('exercises', String(id));
    return true;
  },

  // ── ENTRENADORES Y ASIGNACIÓN DE CLIENTES ──

  // Entrenadores (y owners) de la organización, para asignarles clientes.
  // Solo el owner puede listar /users (ver firestore.rules).
  getCoaches: async () => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return [];
    if (sessionService.getRole() !== 'owner') return [];
    const users = await firestoreService.getDocumentsByQuery('users', [
      { field: 'organizationId', op: '==', value: orgId }
    ]);
    return users
      .filter(u => u.role === 'coach' || u.role === 'owner')
      .sort((a, b) => (a.fullName || a.email || '').localeCompare(b.fullName || b.email || ''));
  },

  // Color con el que el owner quiere ver a este entrenador en el calendario.
  // Se guarda en su ficha de usuario; solo el owner puede escribir en /users.
  setCoachColor: async (uid, color) => {
    if (sessionService.getRole() !== 'owner') {
      throw new Error('Solo un owner puede cambiar el color de un entrenador.');
    }
    await firestoreService.updateDocument('users', String(uid), { calendarColor: color });
    return color;
  },

  // Vincula una cuenta de usuario con una ficha de cliente.
  // Escribe los DOS lados: users.clientId y clients.linkedUserId. El segundo
  // es imprescindible: la regla de Firestore que deja a un cliente leer su
  // propia ficha compara resource.data.linkedUserId con su uid.
  linkUserToClient: async (userId, clientId) => {
    if (sessionService.getRole() !== 'owner') {
      throw new Error('Solo el owner puede vincular fichas.');
    }
    const orgId = sessionService.getOrgId();
    const now = new Date().toISOString();

    // Si la ficha ya estaba vinculada a otra cuenta, se libera esa primero
    const users = await firestoreService.getDocumentsByQuery('users', [
      { field: 'organizationId', op: '==', value: orgId }
    ]);
    for (const u of users) {
      if (String(u.clientId || '') === String(clientId) && String(u.uid || u.id) !== String(userId)) {
        await firestoreService.updateDocument('users', String(u.uid || u.id), {
          clientId: null,
          updatedAt: now
        });
      }
    }

    // El email de contacto de la ficha pasa a ser el de la cuenta vinculada,
    // para que ambos coincidan siempre. Se lee el documento concreto porque
    // una cuenta pendiente de asignar todavía tiene organizationId a null y
    // no saldría en la consulta filtrada por organización.
    let cuenta = users.find(u => String(u.uid || u.id) === String(userId));
    if (!cuenta) {
      cuenta = await firestoreService.getDocument('users', String(userId));
    }

    const ficha = await firestoreService.getDocument('clients', String(clientId));
    const cambios = { linkedUserId: String(userId), updatedAt: now };

    if (cuenta?.email) {
      // Se guarda el email de contacto original para poder devolverlo al
      // desvincular. Solo la primera vez: si la ficha ya estaba vinculada,
      // su email actual es el de la cuenta anterior, no el original.
      if (!ficha?.linkedUserId) {
        cambios.emailBeforeLink = ficha?.email || '';
      }
      cambios.email = cuenta.email;
    }

    await firestoreService.updateDocument('clients', String(clientId), cambios);

    await firestoreService.updateDocument('users', String(userId), {
      clientId: String(clientId),
      status: 'active',
      organizationId: orgId,
      updatedAt: now
    });

    return true;
  },

  // Elimina una cuenta de la app: libera su ficha (que conserva todo su
  // historial) y borra su perfil users/{uid}. Sin perfil, la persona deja de
  // tener acceso a nada. Su usuario de inicio de sesión sigue existiendo en
  // Firebase Authentication, porque borrarlo solo puede hacerse desde un
  // servidor; si vuelve a entrar, aparece como cuenta nueva pendiente de
  // asignar, sin acceso a ninguna ficha.
  deleteUser: async (user) => {
    if (sessionService.getRole() !== 'owner') {
      throw new Error('Solo el owner puede eliminar usuarios.');
    }
    const userId = String(user.uid || user.id);
    if (userId === String(sessionService.getUserId())) {
      throw new Error('No puedes eliminar tu propia cuenta.');
    }
    if (user.role === 'owner') {
      throw new Error('Quita primero el rol de owner a esta cuenta.');
    }

    if (user.clientId) {
      await storage.unlinkUserFromClient(userId, user.clientId);
    }
    await firestoreService.deleteDocument('users', userId);
    return true;
  },

  // Deshace la vinculación por ambos lados.
  unlinkUserFromClient: async (userId, clientId) => {
    if (sessionService.getRole() !== 'owner') {
      throw new Error('Solo el owner puede desvincular fichas.');
    }
    const now = new Date().toISOString();
    if (clientId) {
      const ficha = await firestoreService.getDocument('clients', String(clientId));
      const cambios = { linkedUserId: null, updatedAt: now };

      // Se devuelve el email de contacto que tenía antes de vincularse
      // (cadena vacía si no tenía). Si la ficha se vinculó antes de que
      // existiera este guardado, emailBeforeLink no está y se deja el email
      // actual tal cual, en vez de inventarse un valor.
      if (ficha && ficha.emailBeforeLink !== undefined) {
        cambios.email = ficha.emailBeforeLink || '';
        cambios.emailBeforeLink = null;
      }

      await firestoreService.updateDocument('clients', String(clientId), cambios);
    }
    await firestoreService.updateDocument('users', String(userId), {
      clientId: null,
      updatedAt: now
    });
    return true;
  },

  // Vincula (o desvincula, pasando null) un cliente a un entrenador.
  assignClientToCoach: async (clientId, coachId) => {
    if (sessionService.getRole() !== 'owner') {
      throw new Error('Solo el owner puede asignar entrenadores.');
    }
    await firestoreService.updateDocument('clients', String(clientId), {
      coachId: coachId ? String(coachId) : null,
      updatedAt: new Date().toISOString()
    });
    return true;
  },

  // CLIENTES
  // Alcance según rol: el owner ve todos los de la organización; un coach
  // solo los que tenga asignados; un cliente solo su propia ficha.
  getClients: async () => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return [];

    // El coach consulta filtrando por coachId en la propia query, no en
    // memoria: las reglas de Firestore rechazan una query que no puedan
    // demostrar que cumple la restricción.
    const filters = [{ field: 'orgId', op: '==', value: orgId }];
    const role = sessionService.getRole();
    if (role === 'coach') {
      filters.push({ field: 'coachId', op: '==', value: sessionService.getUserId() || '__none__' });
    } else if (role === 'client') {
      // Mismo motivo que el coach: la regla deja al cliente leer solo la
      // ficha cuyo linkedUserId es su uid, así que la restricción tiene que
      // ir en la query. Sin esto Firestore rechazaba el listado entero y el
      // cliente se quedaba sin ficha (y por tanto sin calendario).
      filters.push({ field: 'linkedUserId', op: '==', value: sessionService.getUserId() || '__none__' });
    }
    return firestoreService.getDocumentsByQuery('clients', filters);
  },

  getClientById: async (id) => {
    return firestoreService.getDocument('clients', String(id));
  },
  saveClient: async (client) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) throw new Error('No active organization');

    let savedClient = { ...client, orgId };

    // Si crea la ficha un coach, se le asigna automáticamente: de lo contrario
    // quedaría sin coachId y las reglas de Firestore le negarían el acceso a
    // la ficha que acaba de crear.
    if (!client.id && savedClient.coachId === undefined) {
      savedClient.coachId = sessionService.getRole() === 'coach'
        ? (sessionService.getUserId() || null)
        : null;
    }

    if (client.id) {
      // Update
      savedClient.updatedAt = new Date().toISOString();
      const before = await firestoreService.getDocument('clients', String(client.id)).catch(() => null);
      await firestoreService.setDocument('clients', String(client.id), savedClient);
      // Cambian sus grupos o su estado: se pone al día lo de sus equipos.
      if (before && rosterChanged(before, { ...before, ...savedClient })) syncTeamsLater({ clientIds: [String(client.id)] });
    } else {
      // Create
      savedClient.id = generateUUID();
      savedClient.createdAt = new Date().toISOString();
      savedClient.updatedAt = new Date().toISOString();
      await firestoreService.setDocument('clients', savedClient.id, savedClient);
      if (rosterChanged({}, savedClient)) syncTeamsLater({ clientIds: [savedClient.id] });
    }

    return savedClient;
  },
  deleteClient: async (id) => {
    await firestoreService.deleteDocument('clients', String(id));
    return true;
  },
  // ANAMNESIS
  getAnamnesisByClientId: async (clientId) => {
    // Una ficha por cliente. Antes se devolvía la lista entera y las
    // pantallas la leían como un objeto: no se mostraba nada y cada guardado
    // creaba un documento nuevo. Si hay varios (de esa época), la más reciente.
    const list = await getClientCollection('anamnesis', clientId);
    if (list.length === 0) return null;
    const stamp = (a) => new Date(a.updatedAt || a.createdAt || 0).getTime();
    return list.reduce((latest, a) => (stamp(a) > stamp(latest) ? a : latest));
  },
  saveAnamnesis: async (anamnesis) => {
    const orgId = sessionService.getOrgId();
    let saved = { ...anamnesis, orgId };
    if (!saved.id) { saved.id = generateUUID(); saved.createdAt = new Date().toISOString(); }
    saved.updatedAt = new Date().toISOString();
    await firestoreService.setDocument('anamnesis', String(saved.id), saved);
    return saved;
  },
  getTestDefinitions: async () => {
    return await getCollection('test_definitions');
  },
  saveTestDefinition: async (definition) => {
    const orgId = sessionService.getOrgId();
    let saved = { ...definition, orgId };
    if (!saved.id) {
      saved.id = generateUUID();
      saved.status = 'active';
      saved.createdAt = new Date().toISOString();
    }
    saved.updatedAt = new Date().toISOString();
    await firestoreService.setDocument('test_definitions', String(saved.id), saved);
    return saved;
  },

  getTestCategories: async () => storage.getEntities(KEYS.TEST_CATEGORIES),
  // Test numérico creado al vuelo; sin categorías en el catálogo se crea "General".
  createTestDefinition: async ({ name, unit, comparisonDirection, categoryId }) => {
    const cats = await storage.getTestCategories();
    const cat = cats.find(c => String(c.id) === String(categoryId)) || cats[0] || await storage.saveEntity(KEYS.TEST_CATEGORIES, { name: 'General' });
    return storage.saveEntity(KEYS.TEST_DEFINITIONS, {
      name, categoryId: String(cat.id), type: 'number', valueType: 'number', unit, defaultUnit: unit, comparisonDirection, allowClientEntry: false, frequencyWeeks: null
    });
  },
  // Añade al catálogo los tests de salto que falten (categoría "Saltos", en cm).
  // `shorts` = cuáles (CMJ, SJ...); sin él, todos. Devuelve cuántos ha añadido.
  addJumpTests: (shorts = null) => {
    jumpTestsQueue = jumpTestsQueue.catch(() => {}).then(async () => {
      const defs = await storage.getTestDefinitions();
      const has = (t) => defs.some(d => String(d.name || '').toUpperCase().split(/[^A-ZÁÉÍÓÚÑ0-9]+/).includes(t.short) || d.name?.trim().toLowerCase() === t.name.toLowerCase());
      const missing = JUMP_TESTS.filter(t => (!shorts || shorts.includes(t.short)) && !has(t));
      if (!missing.length) return 0;
      const cats = await storage.getTestCategories();
      const cat = cats.find(c => c.name.trim().toLowerCase() === 'saltos') || await storage.saveEntity(KEYS.TEST_CATEGORIES, { name: 'Saltos' });
      for (const t of missing) {
        await storage.saveEntity(KEYS.TEST_DEFINITIONS, {
          name: t.name, categoryId: String(cat.id), type: 'number', valueType: 'number', unit: 'cm', defaultUnit: 'cm',
          comparisonDirection: 'higher', protocol: t.protocol, isJump: true, allowClientEntry: false, frequencyWeeks: null
        });
      }
      return missing.length;
    });
    return jumpTestsQueue;
  },

  // MARCAS (1RM) del deportista: cada una es un registro con su fecha; las
  // nuevas no sustituyen a las anteriores (historial). Ver utils/marks.js.
  getClientMarks: async (clientId) => getClientCollection('client_marks', clientId),
  // value = 1RM. load/reps/rir = la serie de la que sale (null en las antiguas).
  // Con `id` se corrige la que ya existe. Las que salen de un entrenamiento
  // (día de test o récord) van ligadas a su resultado: `resultId` y
  // `dismissed` si se ha descartado (ver utils/marks.js).
  saveClientMark: async ({ id, clientId, exerciseId, exerciseName, value, date, load, reps, rir, source, resultId, dismissed, createdBy, createdAt }) => {
    const orgId = sessionService.getOrgId();
    const now = new Date().toISOString();
    const saved = {
      id: resultId ? linkedMarkId(resultId, exerciseId) : (id || generateUUID()),
      orgId,
      clientId: String(clientId),
      exerciseId: String(exerciseId),
      exerciseName: String(exerciseName || ''),
      value: Number(value),
      load: load ?? null,
      reps: reps ?? null,
      rir: rir ?? null,
      date: String(date),
      source: source || 'coach',
      ...(resultId ? { resultId: String(resultId), dismissed: dismissed === true } : {}),
      createdBy: createdBy || sessionService.getUserId() || '',
      createdAt: createdAt || now,
      updatedAt: now
    };
    await firestoreService.setDocument('client_marks', saved.id, saved);
    forgetMarks();
    return saved;
  },
  deleteClientMark: async (id) => {
    await firestoreService.deleteDocument('client_marks', String(id));
    forgetMarks();
  },
  // Peso corporal añadido por el entrenador en la ficha (fase 14). El de las
  // valoraciones y el del check-in siguen en su sitio.
  getBodyWeights: async (clientId) => getClientCollection('body_weights', clientId),
  saveBodyWeight: async ({ id, clientId, value, date, createdBy, createdAt }) => {
    const now = new Date().toISOString();
    const saved = {
      id: id || generateUUID(),
      orgId: sessionService.getOrgId(),
      clientId: String(clientId),
      value: Number(value),
      date: String(date),
      createdBy: createdBy || sessionService.getUserId() || '',
      createdAt: createdAt || now,
      updatedAt: now
    };
    await firestoreService.setDocument('body_weights', saved.id, saved);
    return saved;
  },
  deleteBodyWeight: async (id) => firestoreService.deleteDocument('body_weights', String(id)),
  // Valoraciones (fase 9d): clients/{clientId}/assessments. Solo entrenador u
  // owner; el deportista no las ve.
  getAssessments: async (clientId) => {
    if (!clientId) return [];
    return firestoreService.getDocumentsByQuery(`clients/${clientId}/assessments`, []);
  },
  // Guarda una valoración (borrador o guardada). Solo los campos que admiten las reglas.
  saveAssessment: async (clientId, assessment) => {
    const orgId = sessionService.getOrgId();
    const now = new Date().toISOString();
    const saved = cleanForSave({
      id: assessment.id,
      orgId,
      clientId: String(clientId),
      status: assessment.status === 'saved' ? 'saved' : 'draft',
      date: assessment.date || null,
      savedAt: assessment.savedAt || null,
      createdBy: assessment.createdBy || sessionService.getUserId() || '',
      createdAt: assessment.createdAt || now,
      updatedAt: now,
      sections: assessment.sections || {},
      quant: assessment.quant || [],
    });
    await firestoreService.setDocument(`clients/${clientId}/assessments`, saved.id, saved);
    return saved;
  },
  // Objetivos y limitantes del deportista (fase 9c). Los valores que faltan se
  // guardan como null: Firestore no admite undefined.
  getClientGoals: async (clientId) => getClientCollection('client_goals', clientId),
  saveClientGoal: async (goal) => {
    const orgId = sessionService.getOrgId();
    const now = new Date().toISOString();
    const nul = (v) => (v === undefined || v === '' ? null : v);
    const numOrNull = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
    const saved = {
      id: goal.id || generateUUID(),
      orgId,
      clientId: String(goal.clientId),
      title: String(goal.title || '').trim(),
      type: goal.type,
      testDefinitionId: nul(goal.testDefinitionId),
      exerciseId: nul(goal.exerciseId),
      exerciseName: nul(goal.exerciseName),
      unit: nul(goal.unit),
      startValue: numOrNull(goal.startValue),
      targetValue: numOrNull(goal.targetValue),
      currentValue: numOrNull(goal.currentValue),
      targetText: nul(goal.targetText),
      deadline: nul(goal.deadline),
      status: goal.status || 'active',
      achievedAt: nul(goal.achievedAt),
      createdBy: goal.createdBy || sessionService.getUserId() || '',
      createdAt: goal.createdAt || now,
      updatedAt: now
    };
    await firestoreService.setDocument('client_goals', saved.id, saved);
    return saved;
  },
  deleteClientGoal: async (id) => firestoreService.deleteDocument('client_goals', String(id)),
  getClientLimitations: async (clientId) => getClientCollection('client_limitations', clientId),
  saveClientLimitation: async (lim) => {
    const orgId = sessionService.getOrgId();
    const now = new Date().toISOString();
    const nul = (v) => (v === undefined || v === '' ? null : v);
    const saved = {
      id: lim.id || generateUUID(),
      orgId,
      clientId: String(lim.clientId),
      title: String(lim.title || '').trim(),
      zone: nul(lim.zone),
      since: nul(lim.since),
      status: lim.status || 'active',
      note: nul(lim.note),
      createdBy: lim.createdBy || sessionService.getUserId() || '',
      createdAt: lim.createdAt || now,
      updatedAt: now
    };
    await firestoreService.setDocument('client_limitations', saved.id, saved);
    return saved;
  },
  deleteClientLimitation: async (id) => firestoreService.deleteDocument('client_limitations', String(id)),

  // Todas las marcas vigentes: las guardadas, las de los días de test (se
  // calculan con sus entrenamientos) y las de los tests de 1RM.
  // Devuelve { marks, map, saved }: marks = lista plana, map = Map por
  // ejercicio, saved = los registros tal cual (también los descartados).
  // `results`, `definitions` y `exercises`: si ya se tienen, no se vuelven a pedir.
  getClientMarkData: async (clientId, { results, definitions, exercises } = {}) => {
    const orgId = sessionService.getOrgId();
    const [saved, tests, defs, exs, sessions] = await Promise.all([
      storage.getClientMarks(clientId),
      storage.getTestResults(clientId),
      definitions || storage.getTestDefinitions(),
      exercises || storage.getExercises(),
      results || firestoreService.getDocumentsByQuery('workout_results', [
        { field: 'orgId', op: '==', value: orgId },
        { field: 'clientId', op: '==', value: String(clientId) },
        { field: 'hasTest', op: '==', value: true }
      ])
    ]);
    const marks = [...effectiveMarks(saved, sessions), ...marksFromTests(tests, defs, exs)];
    return { marks, map: buildMarkMap(marks), saved };
  },
  // Resultados (ids) con un posible récord entre los recientes de varios
  // clientes (Hoy). Solo si hay candidato se leen todos los de ese cliente,
  // para no proponer algo que ya superó antes.
  getRecordResultIds: async (recentResults) => {
    const byClient = new Map();
    recentResults.forEach(r => { const k = String(r.clientId); byClient.set(k, [...(byClient.get(k) || []), r]); });
    if (!byClient.size) return new Set();
    const [definitions, exercises] = await Promise.all([storage.getTestDefinitions(), storage.getExercises()]);
    const ids = await Promise.all([...byClient].map(async ([clientId, recent]) => {
      try {
        const data = await storage.getClientMarkData(clientId, { definitions, exercises });
        if (!recordProposals({ results: recent, ...data }).size) return [];
        const all = await storage.getWorkoutResults(clientId);
        return [...recordProposals({ results: all, ...data }).values()].map(p => p.resultId);
      } catch (err) { console.error('Posibles récords', err); return []; }
    }));
    return new Set(ids.flat());
  },

  // CHECK-IN SEMANAL (fase 10): uno por deportista y semana, id "{clientId}_{weekKey}".
  getClientCheckins: async (clientId) => getClientCollection('checkins', clientId),
  // Los de varios clientes (Hoy): una consulta por cliente, porque las reglas
  // solo dejan leer los de clientes que el usuario puede ver.
  getCheckinsForClients: async (clients) => {
    const lists = await Promise.all((clients || []).map(c =>
      getClientCollection('checkins', c.id).catch(err => { console.error('Check-ins', err); return []; })));
    return lists.flat();
  },
  saveCheckin: async ({ clientId, weekKey, answers, weight }) => {
    const orgId = sessionService.getOrgId();
    const now = new Date().toISOString();
    const id = `${clientId}_${weekKey}`;
    const saved = {
      id, orgId, clientId: String(clientId), weekKey, status: 'submitted',
      submittedAt: now, createdAt: now, updatedAt: now
    };
    if (answers && answers.length > 0) saved.answers = answers;
    if (weight !== null && weight !== undefined && weight !== '') saved.weight = Number(weight);
    await firestoreService.setDocument('checkins', id, saved, false);
    return saved;
  },

  // Plantilla del check-in de la organización (Ajustes › Catálogos › Check-in).
  // Sin plantilla guardada (o sin permiso para leerla) se usa la de por defecto.
  getCheckinTemplate: async () => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return normalizeTemplate(null);
    try {
      return normalizeTemplate(await firestoreService.getDocument('checkin_templates', String(orgId)));
    } catch (err) {
      console.warn('Plantilla de check-in no disponible, se usa la de por defecto', err);
      return normalizeTemplate(null);
    }
  },
  saveCheckinTemplate: async (template) => {
    const orgId = sessionService.getOrgId();
    const clean = normalizeTemplate(template);
    const now = new Date().toISOString();
    const saved = { id: String(orgId), orgId, dayOfWeek: clean.dayOfWeek, questions: clean.questions, updatedAt: now };
    await firestoreService.setDocument('checkin_templates', String(orgId), saved, true);
    return clean;
  },

  // Plantillas de mensaje (WhatsApp / email) de la organización. Sin plantilla
  // guardada (o sin permiso) se usan las de por defecto.
  getMessageTemplates: async () => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return normalizeTemplates(null);
    try {
      return normalizeTemplates(await firestoreService.getDocument('message_templates', String(orgId)));
    } catch (err) {
      console.warn('Plantillas de mensaje no disponibles, se usan las de por defecto', err);
      return normalizeTemplates(null);
    }
  },
  saveMessageTemplates: async (templates) => {
    const orgId = sessionService.getOrgId();
    const clean = normalizeTemplates(templates);
    const saved = { id: String(orgId), orgId, ...clean, updatedAt: new Date().toISOString() };
    await firestoreService.setDocument('message_templates', String(orgId), saved, true);
    return clean;
  },

  // El entrenador marca el check-in como visto y, si quiere, responde.
  reviewCheckin: async (id, reply, reviewerName) => {
    const now = new Date().toISOString();
    const patch = { reviewedAt: now, reviewedBy: sessionService.getUserId() || '', reviewedByName: reviewerName || '', updatedAt: now };
    if (reply && reply.trim()) { patch.coachReply = reply.trim(); patch.coachReplyAt = now; }
    await firestoreService.setDocument('checkins', String(id), patch, true);
  },

  // RESULTADOS DE TESTS
  getTestResults: async (clientId = null) => {
    // Sin clientId solo el owner puede listar los de toda la organización.
    if (!clientId) return getCollection('test_results');
    return getClientCollection('test_results', clientId);
  },
  getTestResultsByDefinition: async (clientId, testDefinitionId) => {
    const list = await getClientCollection('test_results', clientId);
    return list.filter(r => String(r.testDefinitionId) === String(testDefinitionId));
  },
  saveTestResult: async (result) => {
    const orgId = sessionService.getOrgId();
    let saved = { ...result, orgId };
    if (!saved.id) {
      saved.id = generateUUID();
      saved.createdAt = new Date().toISOString();
    }
    saved.updatedAt = new Date().toISOString();
    await firestoreService.setDocument('test_results', String(saved.id), saved);
    forgetMarks();
    return saved;
  },
  deleteTestResult: async (id) => {
    await firestoreService.deleteDocument('test_results', String(id));
    forgetMarks();
    return true;
  },

  // ENTRENAMIENTOS (Fase 5)
  getWorkouts: async () => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return [];
    return firestoreService.getDocumentsByQuery('workouts', [
      { field: 'orgId', op: '==', value: orgId }
    ]);
  },
  getWorkoutById: async (id) => {
    return firestoreService.getDocument('workouts', String(id));
  },
  saveWorkout: async (workout) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) throw new Error('No active organization');

    let saved = { ...workout, orgId };

    if (workout.id) {
      saved.updatedAt = new Date().toISOString();
      await firestoreService.setDocument('workouts', String(workout.id), saved);
    } else {
      saved.id = generateUUID();
      saved.createdAt = new Date().toISOString();
      saved.updatedAt = new Date().toISOString();
      await firestoreService.setDocument('workouts', saved.id, saved);
    }

    return saved;
  },
  deleteWorkout: async (id) => {
    await firestoreService.deleteDocument('workouts', String(id));
    // En Firestore deberíamos hacer limpieza por backend o Cloud Function,
    // pero temporalmente dejamos la eliminación directa del lado cliente.
    return true;
  },

  duplicateWorkout: async (id) => {
    const workout = await storage.getWorkoutById(id);
    if (!workout) throw new Error("Entrenamiento no encontrado.");

    const cloned = {
      name: `[Copia] - ${workout.name}`,
      description: workout.description || '',
      // Las sesiones antiguas pueden no tener duración; Firestore rechaza undefined.
      ...(workout.estimatedDurationMinutes !== undefined ? { estimatedDurationMinutes: workout.estimatedDurationMinutes } : {}),
      tags: workout.tags || null,
      kindOverride: workout.kindOverride || null,
      // Ids nuevos para bloques y ejercicios: son dos entrenamientos
      // independientes a partir de aquí, y reutilizar los mismos ids podría
      // confundir el drag&drop/las keys de React si ambos se llegan a
      // renderizar en la misma vista (p. ej. al construir un programa).
      blocks: (workout.blocks || []).map(b => ({
        ...b,
        id: generateUUID(),
        exercises: (b.exercises || []).map(e => ({
          ...e,
          id: generateUUID()
        }))
      }))
    };

    return storage.saveWorkout(cloned);
  },

  // ASIGNACIONES (Fase 5)
  // ASIGNACIONES (Fase 5)
  getWorkoutAssignments: async (clientId = null, groupId = null) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return [];

    let filters = [{ field: 'orgId', op: '==', value: orgId }];
    if (clientId) {
      filters.push({ field: 'clientId', op: '==', value: String(clientId) });
    }
    if (groupId) {
      filters.push({ field: 'groupId', op: '==', value: String(groupId) });
    }

    return firestoreService.getDocumentsByQuery('workout_assignments', filters);
  },

  saveWorkoutAssignment: async (assign) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) throw new Error('No active organization');

    // Validar exclusividad
    if (assign.clientId && assign.groupId) {
      throw new Error("No puedes asignar una rutina a un deportista y a un grupo simultáneamente.");
    }
    if (!assign.clientId && !assign.groupId) {
      throw new Error("Debes especificar un deportista o un grupo para realizar la asignación.");
    }
    if (!assign.workoutId) {
      throw new Error("Integridad: Toda asignación debe tener un workoutId válido.");
    }

    // cycleOccurrences ({ [id de bloque de ciclo]: nº de aparición, desde 0 })
    // lo manda la ventana de asignar; no se guarda en la asignación.
    const { cycleOccurrences, ...assignData } = assign;
    let saved = { ...assignData, orgId };

    // Capturar snapshot profundo de ejercicios si no existe (al crear o editar)
    if (!saved.plannedSnapshot) {
      const template = await storage.getWorkoutById(saved.workoutId);
      if (template) Object.assign(saved, await storage.buildPlannedSnapshot(template, saved.clientId, cycleOccurrences));
    }

    if (!saved.id) {
      saved.id = generateUUID();
    }

    // Transacción directa: asignación + auditoría (ver domainWrites.js).
    await saveAssignmentTx(saved);

    // RECALCULAR PROGRESO DERIVADO SI TIENE PROGRAMA VINCULADO
    if (saved.programAssignmentId) {
      await storage.updateAssignmentProgress(saved.programAssignmentId);
    }

    return saved;
  },

  // Copia de una sesión para una persona, con los ejercicios de los ciclos ya
  // resueltos con sus Marcas: { plannedSnapshot, cycleIds? }.
  buildPlannedSnapshot: async (template, clientId, cycleOccurrences = null, exercises = null) => {
    const lib = exercises || await storage.getExercises();
    const plannedSnapshot = {
      templateWorkoutId: template.id,
      templateVersion: 1,
      capturedAt: new Date().toISOString(),
      name: template.name,
      description: template.description || '',
      estimatedDurationMinutes: template.estimatedDurationMinutes || 60,
      ...(template.kindOverride ? { kindOverride: template.kindOverride } : {}),
      // Bloque: tipo, nombre, descripción y series. Firestore rechaza
      // undefined, así que los campos que falten en plantillas antiguas
      // se guardan vacíos y los retirados no se copian.
      blocks: await Promise.all((template.blocks || []).map(async b => (b.type === 'cycle'
        // Bloque de ciclo (fase 9): se guarda el contenido concreto de la
        // aparición que le toca a este deportista.
        ? await storage.buildCycleSnapshotBlock(b, { clientId }, lib, cycleOccurrences?.[b.id])
        : {
        id: b.id,
        type: b.type || 'free',
        name: b.name,
        description: b.description || '',
        order: b.order ?? 0,
        rounds: Number(b.rounds) || 1,
        // Estructura de los bloques de cardio (fase 8), solo si la hay.
        ...(b.intervals ? { intervals: b.intervals } : {}),
        ...(b.continuous ? { continuous: b.continuous } : {}),
        ...(b.mixed ? { mixed: b.mixed } : {}),
        exercises: (b.exercises || []).map(e => {
          const item = lib.find(ex => String(ex.id) === String(e.exerciseId));
          const exName = item?.name || 'Ejercicio';
          return {
            ...e,
            exerciseName: exName,
            // Seguimiento de cargas ya resuelto (sesión o biblioteca)
            trackLoads: resolveTrackLoads(e, item)
          };
        })
      }))),
    };
    const cycleIds = [...new Set(plannedSnapshot.blocks.map(b => b.cycleRef?.cycleId).filter(Boolean))];
    return { plannedSnapshot, ...(cycleIds.length > 0 ? { cycleIds } : {}) };
  },

  // Bloque de ciclo ya resuelto para un deportista: los ejercicios de la
  // aparición `occurrence` (0 = la primera; si no se indica, las veces que ya
  // tiene asignado el ciclo) con los kg calculados con su 1RM.
  buildCycleSnapshotBlock: async (b, assign, exercises, occurrence) => {
    const common = { id: b.id, type: 'cycle', name: b.cycleName || b.name, description: b.description || '', order: b.order, rounds: 0 };
    const cycleRaw = b.cycleId ? await memo(`cycle:${b.cycleId}`, 15000, () => firestoreService.getDocument('cycles', String(b.cycleId))) : null;
    if (!cycleRaw) {
      return { ...common, exercises: [], cycleRef: { cycleId: String(b.cycleId || ''), cycleName: common.name, occurrence: Number(occurrence) || 0, missing: true } };
    }
    const cycle = normalizeCycle(cycleRaw);
    const clientId = assign.clientId ? String(assign.clientId) : null;
    const markMap = clientId ? await memo(`marks:${clientId}`, 15000, async () => (await storage.getClientMarkData(clientId)).map) : new Map();
    const index = Number.isInteger(occurrence) ? occurrence : (clientId ? await storage.countClientCycleUses(clientId, cycle.id) : 0);
    const nameById = new Map(exercises.map(e => [String(e.id), e.name]));
    const { exercises: exs, occurrence: occ } = appearanceExercises(cycle, index, { markMap, exerciseNameById: nameById, newId: generateUUID });
    return {
      ...common,
      name: cycle.name,
      // Con "Seguimiento de cargas" en el ciclo, todos sus ejercicios; si no,
      // los que ya lo tengan en la biblioteca.
      exercises: exs.map(e => ({ ...e, trackLoads: resolveTrackLoads(e, exercises.find(x => String(x.id) === String(e.exerciseId))) })),
      cycleRef: {
        cycleId: String(cycle.id),
        cycleName: cycle.name,
        occurrence: index,
        week: occ?.week ?? null,
        session: occ?.session ?? null,
        label: occ?.label ?? null,
        cycleVersion: cycleRaw.version || 1,
        ...(occ ? {} : { outOfRange: true })
      }
    };
  },

  // CICLOS (fase 9): tablas de ejercicios × apariciones reutilizables.
  // Ver utils/cycles.js.
  getCycles: async () => getCollection('cycles'),
  getCycleById: async (id) => firestoreService.getDocument('cycles', String(id)),
  saveCycle: async (cycle) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) throw new Error('No active organization');
    const now = new Date().toISOString();
    const saved = { ...normalizeCycle(cycle), id: cycle.id || generateUUID(), orgId, updatedAt: now };
    if (!cycle.id) saved.createdAt = now;
    saved.version = (Number(cycle.version) || 0) + 1;
    // Firestore rechaza undefined: se limpia el ciclo entero antes de guardar.
    const clean = JSON.parse(JSON.stringify(saved));
    await firestoreService.setDocument('cycles', String(saved.id), clean, false);
    return clean;
  },
  deleteCycle: async (id) => firestoreService.deleteDocument('cycles', String(id)),
  duplicateCycle: async (id) => {
    const original = await storage.getCycleById(id);
    if (!original) throw new Error('Ciclo no encontrado');
    const { id: _id, createdAt: _c, updatedAt: _u, version: _v, ...rest } = original;
    return storage.saveCycle({
      ...normalizeCycle(rest),
      name: `${original.name} (copia)`,
      rows: normalizeCycle(rest).rows.map(r => ({ ...r, id: generateUUID() }))
    });
  },
  // Asignaciones (de cualquier cliente) que llevan un bloque de este ciclo.
  getCycleAssignments: async (cycleId) => {
    const all = await storage.getWorkoutAssignments();
    return all.filter(a => Array.isArray(a.cycleIds) && a.cycleIds.includes(String(cycleId)));
  },
  // Cuántas veces ha tenido asignado un cliente este ciclo (sin contar las
  // canceladas): la aparición que le toca es esa cifra + 1.
  countClientCycleUses: async (clientId, cycleId) => {
    const list = await storage.getWorkoutAssignments(clientId);
    return list.filter(a => a.status !== 'cancelled' && Array.isArray(a.cycleIds) && a.cycleIds.includes(String(cycleId))).length;
  },
  // "Actualizar sesiones aún no hechas": rehace, con el ciclo ya editado, el
  // bloque de ciclo de las asignaciones que no se han empezado (pendientes o
  // perdidas). Nunca toca las hechas, en curso ni canceladas. Devuelve
  // { updated, skipped }.
  refreshCycleAssignments: async (cycle, assignments) => {
    const exercises = await storage.getExercises();
    const nameById = new Map(exercises.map(e => [String(e.id), e.name]));
    const marksCache = new Map();
    let updated = 0;
    let skipped = 0;
    for (const a of assignments) {
      const fresh = await firestoreService.getDocument('workout_assignments', String(a.id));
      if (!fresh || !['pending', 'missed', undefined, null].includes(fresh.status)) { skipped += 1; continue; }
      let markMap = marksCache.get(fresh.clientId);
      if (!markMap) {
        markMap = (await storage.getClientMarkData(fresh.clientId)).map;
        marksCache.set(fresh.clientId, markMap);
      }
      let changed = false;
      const blocks = (fresh.plannedSnapshot?.blocks || []).map(b => {
        if (b.cycleRef?.cycleId !== cycle.id) return b;
        const occ = occurrenceAt(cycle, b.cycleRef.occurrence);
        if (!occ) return b;
        changed = true;
        const { exercises: exs } = appearanceExercises(cycle, occ.index, { markMap, exerciseNameById: nameById, newId: generateUUID });
        return { ...b, name: cycle.name, exercises: exs, cycleRef: { ...b.cycleRef, week: occ.week, session: occ.session, cycleVersion: cycle.version || 1 } };
      });
      if (!changed) { skipped += 1; continue; }
      await firestoreService.setDocument('workout_assignments', String(a.id), {
        plannedSnapshot: { ...fresh.plannedSnapshot, blocks },
        updatedAt: new Date().toISOString()
      });
      updated += 1;
    }
    return { updated, skipped };
  },

  // PROGRAMAS DE ENTRENAMIENTO (Fase 6)
  getPrograms: async () => {
    return await getCollection('programs');
  },

  // Las semanas y días viven anidados en el propio documento del programa
  // (así los escribe saveProgram). Antes esta función los reconstruía desde
  // program_weeks/program_days, dos colecciones que nunca llegaron a
  // escribirse y que además no están en firestore.rules: cualquier intento
  // de leerlas devolvía "permission-denied" y el editor nunca abría.
  getProgramById: async (id) => {
    const programs = await getCollection('programs');
    return programs.find(item => String(item.id) === String(id)) || null;
  },

  saveProgram: async (program) => {
    if (Number(program.durationWeeks) < 1) throw new Error("La duración del programa debe ser de al menos 1 semana.");
    const orgId = sessionService.getOrgId();
    let saved = { ...program, orgId };
    if (!saved.id) { saved.id = generateUUID(); saved.createdAt = new Date().toISOString(); }
    saved.updatedAt = new Date().toISOString();

    // We will save weeks and days nested to avoid managing collections
    await firestoreService.setDocument('programs', String(saved.id), saved);
    return saved;
  },

  deleteProgram: async (id) => {
    const assigns = await getCollection('program_assignments');
    const teams = await getCollection('team_assignments').catch(() => []);
    if (assigns.some(a => String(a.programId) === String(id)) || teams.some(t => t.status === 'active' && String(t.programId) === String(id))) {
      throw new Error("No se puede eliminar un programa que ha sido asignado.");
    }
    await firestoreService.deleteDocument('programs', String(id));
    return true;
  },

  duplicateProgram: async (id) => {
    const fullProg = await storage.getProgramById(id);
    if (!fullProg) throw new Error("Programa no encontrado.");

    const cloned = {
      name: `[Copia] - ${fullProg.name}`,
      description: fullProg.description,
      durationWeeks: fullProg.durationWeeks,
      weeks: fullProg.weeks.map(w => ({
        weekNumber: w.weekNumber,
        name: w.name,
        phase: w.phase,
        objectives: w.objectives,
        notes: w.notes,
        days: w.days.map(d => ({
          dayOffset: d.dayOffset,
          restDay: d.restDay,
          workoutId: d.workoutId,
          workoutVersion: d.workoutVersion,
          notes: d.notes
        }))
      }))
    };

    return storage.saveProgram(cloned);
  },

  getWorkoutAssignmentById: async (id) => firestoreService.getDocument('workout_assignments', String(id)),

  // ASIGNACIONES DE EQUIPO (fase 16-17): las escribe services/teamSync.js.
  getTeamAssignments: async () => getCollection('team_assignments'),
  getTeamAssignment: async (id) => firestoreService.getDocument('team_assignments', String(id)),
  // Copias de un equipo (de una sesión suya, si se indica).
  getTeamCopies: async (teamId, sid = null) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return [];
    return firestoreService.getDocumentsByQuery('workout_assignments', [
      { field: 'orgId', op: '==', value: orgId },
      { field: 'teamAssignmentId', op: '==', value: String(teamId) },
      ...(sid ? [{ field: 'teamSessionId', op: '==', value: String(sid) }] : [])
    ]);
  },

  // ASIGNACIONES DE PROGRAMAS Y GENERACIÓN DE SESIONES
  getProgramAssignments: async (clientId = null) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return [];

    // El filtro por cliente va en la query, no en memoria: si no, un cliente
    // pide el listado completo de la organización y Firestore lo deniega.
    const filters = [{ field: 'orgId', op: '==', value: orgId }];
    if (clientId) {
      filters.push({ field: 'clientId', op: '==', value: String(clientId) });
    }
    return firestoreService.getDocumentsByQuery('program_assignments', filters);
  },

  saveProgramAssignment: async (assign) => {
    const orgId = sessionService.getOrgId();
    let saved = { ...assign, orgId };
    if (!saved.id) {
      saved.id = generateUUID();
      saved.createdAt = new Date().toISOString();
      saved.status = 'active';
      saved.progressPercentage = 0;
    }
    saved.updatedAt = new Date().toISOString();
    await firestoreService.setDocument('program_assignments', String(saved.id), saved);
    return saved;
  },

  // Sesiones de una asignación de programa (por cliente, para que las reglas
  // dejen leer). status opcional: 'pending'...
  getProgramAssignmentSessions: async (pa) => {
    const orgId = sessionService.getOrgId();
    if (!orgId || !pa?.clientId) return [];
    return firestoreService.getDocumentsByQuery('workout_assignments', [
      { field: 'orgId', op: '==', value: orgId },
      { field: 'clientId', op: '==', value: String(pa.clientId) },
      { field: 'programAssignmentId', op: '==', value: String(pa.id) }
    ]);
  },

  // Cancela asignaciones de programa. Con removePending también cancela sus
  // sesiones aún no hechas (pendientes); las hechas se conservan siempre.
  // → { cancelled, removed }
  cancelProgramAssignments: async (assignments, { removePending = true } = {}) => {
    let removed = 0;
    for (const pa of assignments) {
      if (removePending) {
        const sessions = await storage.getProgramAssignmentSessions(pa);
        for (const wa of sessions.filter(x => x.status === 'pending')) {
          await cancelAssignmentTx(wa.id, 'Programa cancelado');
          removed += 1;
        }
      }
      await storage.saveProgramAssignment({ ...pa, status: 'cancelled', cancelledAt: new Date().toISOString(), forceOverlap: true });
      if (removePending) await storage.updateAssignmentProgress(pa.id).catch(() => {});
    }
    return { cancelled: assignments.length, removed };
  },

  deleteProgramAssignment: async (id) => {
    await firestoreService.deleteDocument('program_assignments', String(id));
    return true;
  },

  updateAssignmentProgress: async (assignmentId) => {
    const assign = await firestoreService.getDocument('program_assignments', String(assignmentId));
    if (!assign) return;
    // Un programa cancelado no cambia de estado por el progreso.
    if (assign.status === 'cancelled') return;
    // Solo las de este programa y esta persona. Las canceladas no cuentan.
    const linked = (await storage.getProgramAssignmentSessions({ ...assign, id: String(assignmentId) })).filter(wa => wa.status !== 'cancelled');

    if (linked.length === 0) {
      assign.progressPercentage = 0;
    } else {
      const completed = linked.filter(wa => wa.status === 'completed' || wa.status === 'skipped');
      assign.progressPercentage = Math.round((completed.length / linked.length) * 100);
    }
    if (assign.progressPercentage === 100) assign.status = 'completed';
    else if (assign.status === 'completed' && assign.progressPercentage < 100) assign.status = 'active';
    assign.updatedAt = new Date().toISOString();
    await firestoreService.setDocument('program_assignments', String(assignmentId), assign);
  },

  getPrivateNotes: async (clientId = null) => {
    // Sin clientId solo el owner puede listar las de toda la organización.
    if (!clientId) return getCollection('private_notes');
    return getClientCollection('private_notes', clientId);
  },
  savePrivateNote: async (note) => {
    const orgId = sessionService.getOrgId();
    let saved = { ...note, orgId };
    if (!saved.id) {
      saved.id = generateUUID();
      saved.createdAt = new Date().toISOString();
    }
    saved.updatedAt = new Date().toISOString();
    await firestoreService.setDocument('private_notes', String(saved.id), saved);
    return saved;
  },

  updateWorkoutAssignmentSnapshot: async (assignmentId, snapshot) => {
    const wa = await firestoreService.getDocument('workout_assignments', String(assignmentId));
    if (wa) {
      wa.plannedSnapshot = snapshot;
      wa.updatedAt = new Date().toISOString();
      await firestoreService.setDocument('workout_assignments', String(assignmentId), wa);
    }
  },
  syncMissedAssignments: async () => {
    // Solo entrenadores: un cliente no puede leer las asignaciones de toda la
    // organización ni escribir en workout_assignments (ver firestore.rules).
    const role = sessionService.getRole();
    if (role !== 'owner' && role !== 'coach') return;

    const now = new Date();
    const todayStr = toDateKey(now);
    const waList = await getCollection('workout_assignments');
    for (const a of waList) {
      if (a.status === 'pending' || a.status === 'in_progress') {
        if (a.scheduledAt && a.scheduledAt < todayStr) {
          a.status = 'missed';
          a.updatedAt = now.toISOString();
          await firestoreService.setDocument('workout_assignments', String(a.id), a);
          if (a.programAssignmentId) await storage.updateAssignmentProgress(a.programAssignmentId);
        }
      }
    }
  },
  revertMissedAssignment: async (assignmentId) => {
    const wa = await firestoreService.getDocument('workout_assignments', String(assignmentId));
    if (wa && wa.status === 'missed') {
      wa.status = 'pending';
      wa.updatedAt = new Date().toISOString();
      await firestoreService.setDocument('workout_assignments', String(assignmentId), wa);
      if (wa.programAssignmentId) await storage.updateAssignmentProgress(wa.programAssignmentId);
    }
  },

  // Adherencia de los últimos periodDays días. Solo pide ese tramo de
  // asignaciones y resultados (no las colecciones enteras). Se pueden pasar
  // ya cargados ({ assignments, results }) para no repetir las consultas.
  getComplianceMetrics: async (periodDays = 30, preloaded = null) => {
    const today = toDateKey(new Date());
    const from = addDays(today, -periodDays);
    const [assignments, results] = preloaded
      ? [preloaded.assignments || [], preloaded.results || []]
      : await Promise.all([
          getOrgDocsInRange('workout_assignments', 'scheduledAt', from, today),
          getOrgDocsInRange('workout_results', 'createdAt', from, `${today}\uf8ff`)
        ]);

    // Filtrar asignaciones dentro del periodo y pasadas
    const eligibleAssignments = assignments.filter(a => {
      // Excluir canceladas
      if (a.status === 'cancelled') return false;
      // Excluir futuras
      if (isFuture(a.scheduledAt)) return false;
      // Verificar si está dentro del periodo
      return isWithinPeriod(a.scheduledAt, periodDays);
    });

    // 1. Métricas Agregadas
    let totalEligible = 0;
    let totalCompleted = 0;
    let totalMissed = 0;
    let clientMetrics = {};

    eligibleAssignments.forEach(assign => {
      totalEligible++;
      if (assign.status === 'completed') totalCompleted++;
      if (assign.status === 'missed') totalMissed++;

      if (!clientMetrics[assign.clientId]) {
        clientMetrics[assign.clientId] = {
          clientId: assign.clientId,
          eligible: 0,
          completed: 0,
          missed: 0
        };
      }
      clientMetrics[assign.clientId].eligible++;
      if (assign.status === 'completed') clientMetrics[assign.clientId].completed++;
      if (assign.status === 'missed') clientMetrics[assign.clientId].missed++;
    });

    const aggregateAdherence = totalEligible > 0 ? (totalCompleted / totalEligible) * 100 : null;

    // Calcular adherencia por cliente y ordenar (peores primero)
    const clientList = Object.values(clientMetrics).map(c => ({
      ...c,
      adherence: c.eligible > 0 ? (c.completed / c.eligible) * 100 : null
    })).sort((a, b) => (a.adherence || 0) - (b.adherence || 0));

    // Actividad reciente: Sesiones libres o asignaciones completadas en el periodo
    const recentActivity = results.filter(r => {
      if (r.status !== 'submitted') return false;
      // Para sesiones libres, usar createdAt. Para planificadas, createdAt también sirve como fecha de ejecución.
      return isWithinPeriod(r.createdAt, periodDays);
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return {
      aggregate: {
        totalEligible,
        totalCompleted,
        totalMissed,
        adherencePercentage: aggregateAdherence
      },
      clients: clientList,
      recentActivity
    };
  },

  // Asignaciones de la organización entre dos fechas (AAAA-MM-DD), con el
  // filtro en la consulta. Seguimiento de semanas y "Sin sesiones por
  // delante" de la pantalla Hoy.
  getWorkoutAssignmentsInRange: async (from, to) => {
    return getOrgDocsInRange('workout_assignments', 'scheduledAt', from, to);
  },

  // Resultados de la organización de los últimos `days` días (carga de
  // entrenamiento en Hoy).
  getRecentResults: async (days = 42) => {
    const today = toDateKey(new Date());
    return getOrgDocsInRange('workout_results', 'createdAt', addDays(today, -days), `${today}\uf8ff`);
  },

  // Pantalla Hoy: asignaciones y resultados de los últimos `days` días de la
  // organización (dos consultas acotadas por fecha, en paralelo).
  getRecentActivity: async (days = 30) => {
    const today = toDateKey(new Date());
    const from = addDays(today, -days);
    const [assignments, results] = await Promise.allSettled([
      getOrgDocsInRange('workout_assignments', 'scheduledAt', from, today),
      getOrgDocsInRange('workout_results', 'createdAt', from, `${today}\uf8ff`)
    ]);
    return { assignments, results };
  },

  // ── FEEDBACK Y EVOLUCIÓN (FASE 9) ──


  // RESULTADOS Y SEGUIMIENTO
  getWorkoutResults: async (clientId = null) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return [];
    let filters = [{ field: 'orgId', op: '==', value: orgId }];
    if (clientId) {
      filters.push({ field: 'clientId', op: '==', value: String(clientId) });
    }
    return await firestoreService.getDocumentsByQuery('workout_results', filters);
  },

  // clientId es opcional para el coach (sus reglas no lo exigen), pero
  // imprescindible para el cliente: la regla de Firestore solo le deja leer
  // workout_results propios, y sin este filtro en la propia consulta la
  // query entera se deniega (no se evalúa documento a documento). Sin este
  // filtro, al abrir un entrenamiento el cliente se encontraba con un
  // "Missing or insufficient permissions" silencioso y el modal se quedaba
  // vacío, sin bloques ni ejercicios.
  getWorkoutResultByAssignmentId: async (assignmentId, clientId = null) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) return null;
    const filters = [
      { field: 'orgId', op: '==', value: orgId },
      { field: 'assignmentId', op: '==', value: String(assignmentId) }
    ];
    if (clientId) {
      filters.push({ field: 'clientId', op: '==', value: String(clientId) });
    }
    const res = await firestoreService.getDocumentsByQuery('workout_results', filters);
    return res.length > 0 ? res[0] : null;
  },

  saveWorkoutResult: async (result) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) throw new Error('No active organization');

    if (sessionService.getRole() === 'client') {
      if (String(result.clientId) !== String(sessionService.getClientId())) {
        throw new Error("Permiso denegado: No puedes registrar resultados para otro deportista.");
      }
    }

    let saved = { ...result, orgId };
    if (!saved.id) saved.id = generateUUID();

    if (saved.workoutAssignmentId) {
      saved.assignmentId = String(saved.workoutAssignmentId);
    }
    if (saved.assignmentId && !saved.workoutAssignmentId) {
      saved.workoutAssignmentId = saved.assignmentId;
    }

    await saveResultTx(saved);
    return saved;
  },

  deleteWorkoutResult: async (id) => {
    await firestoreService.deleteDocument('workout_results', String(id));
    return true;
  },

  reopenWorkoutResult: async (assignmentId) => {
    const res = await storage.getWorkoutResultByAssignmentId(assignmentId);
    if (res) {
      // Lo aceptado o corregido de esa sesión deja de contar (no se borra).
      const linked = (await storage.getClientMarks(res.clientId)).filter(m => m.resultId === String(res.id) && !m.dismissed);
      for (const m of linked) await storage.saveClientMark({ ...m, dismissed: true });
      await storage.deleteWorkoutResult(res.id);
    }
    const assign = await firestoreService.getDocument('workout_assignments', String(assignmentId));
    if (assign) {
      assign.status = 'in_progress';
      await firestoreService.setDocument('workout_assignments', String(assignmentId), assign);
    }
    return true;
  },

  // Responder a una sesión: guarda el feedback y la deja revisada (a nombre
  // de quien responde y con la hora del servidor). Devuelve el resultado
  // actualizado.
  saveWorkoutFeedback: async (resultId, feedbackText, reviewerName = '') => {
    await reviewResult(resultId, { feedbackText, reviewed: true, reviewerName });
    return firestoreService.getDocument('workout_results', String(resultId));
  },

  // "Marcar como vista": revisada sin feedback (o desmarcarla con reviewed=false).
  markWorkoutResultReviewed: async (resultId, reviewerName = '', reviewed = true) => {
    await reviewResult(resultId, { reviewed, reviewerName });
    return firestoreService.getDocument('workout_results', String(resultId));
  },

  getTestEvolution: async (clientId, testDefinitionId) => {
    const allResults = await getClientCollection('test_results', clientId);
    const defs = await getCollection('test_definitions');

    const testDef = defs.find(d => String(d.id) === String(testDefinitionId));
    if (!testDef) throw new Error("Definición de test no encontrada.");

    // Filtrar cliente y test
    let clientResults = allResults.filter(r =>
      String(r.clientId) === String(clientId) &&
      String(r.testDefinitionId) === String(testDefinitionId)
    );

    // Ordenar cronológicamente (ascendente). Determinismo asegurado: Date -> createdAt -> id
    clientResults.sort((a, b) => {
      const dateA = new Date(a.performedAt || a.createdAt).getTime();
      const dateB = new Date(b.performedAt || b.createdAt).getTime();
      if (dateA !== dateB) return dateA - dateB;

      const createdA = new Date(a.createdAt).getTime();
      const createdB = new Date(b.createdAt).getTime();
      if (createdA !== createdB) return createdA - createdB;

      return String(a.id).localeCompare(String(b.id));
    });

    // Formatear para UI
    const evolution = clientResults.map((r, index) => {
      let value = null;
      if (testDef.valueType === 'number' || testDef.valueType === 'time') {
        value = r.numericValue;
      } else if (testDef.valueType === 'boolean') {
        value = r.booleanValue;
      } else {
        value = r.textValue;
      }

      let variance = null;
      // Solo calcular variación si ambos son numéricos y la unidad coincide
      if (index > 0 && typeof value === 'number') {
        const prev = clientResults[index - 1];
        const prevValue = testDef.valueType === 'number' || testDef.valueType === 'time' ? prev.numericValue : null;

        // Si las unidades guardadas en los resultados son incompatibles, no calculamos variación.
        // Asumimos que son compatibles si la unidad string coincide (o ambas son omitidas).
        if (typeof prevValue === 'number' && (r.unit || '') === (prev.unit || '')) {
          variance = value - prevValue;
        }
      }

      return {
        id: r.id,
        date: r.performedAt || r.createdAt,
        value: value,
        unit: r.unit || testDef.defaultUnit || '',
        variance: variance,
        attemptNumber: r.attemptNumber,
        observations: r.observations
      };
    });

    return {
      testDefinition: testDef,
      evolution
    };
  },

  // ── FASE 10: ANALÍTICA AVANZADA ──

  getAnalyticalType: (exerciseType) => {
    switch (exerciseType) {
      case 'Weight/Reps': return 'strength';
      case 'Time': return 'duration';
      case 'Distance': return 'distance';
      default: return 'unsupported';
    }
  },

  normalizeUnit: (value, unit, baseType) => {
    if (!unit) return { value, unit: '' };
    const u = unit.toLowerCase().trim();
    if (baseType === 'strength') {
      if (u === 'lbs' || u === 'lb') return { value: value * 0.453592, unit: 'kg' };
      if (u === 'kg') return { value, unit: 'kg' };
    }
    if (baseType === 'duration') {
      if (u === 'min') return { value: value * 60, unit: 's' };
      if (u === 's' || u === 'sec') return { value, unit: 's' };
    }
    if (baseType === 'distance') {
      if (u === 'km') return { value: value * 1000, unit: 'm' };
      if (u === 'm') return { value, unit: 'm' };
    }
    return { value: null, unit: 'unknown' }; // Unidad no reconocida
  },

  getExerciseAnalytics: async (clientId, exerciseId, periodDays = null) => {
    // La consulta filtra por clientId en la propia query (no en memoria como
    // getCollection): las reglas de Firestore le deniegan al cliente el
    // listado entero de "workout_results" de la organización, y sin este
    // filtro se rechazaba la consulta completa con "permission-denied" antes
    // de que el filtro en memoria llegase siquiera a ejecutarse.
    const orgId = sessionService.getOrgId();
    const results = orgId
      ? (await firestoreService.getDocumentsByQuery('workout_results', [
          { field: 'orgId', op: '==', value: orgId },
          { field: 'clientId', op: '==', value: String(clientId) }
        ])).filter(r => r.status === 'completed' || r.status === 'submitted')
      : [];
    const exercises = await getCollection('exercises');
    let exerciseDef = exercises.find(e => String(e.id) === String(exerciseId));

    // Si no está en catálogo, buscar en snapshots
    if (!exerciseDef) {
      for (const res of results) {
        if (res.loggedBlocks) {
          const match = res.loggedBlocks.find(b => String(b.exerciseId) === String(exerciseId));
          if (match && match.exerciseSnapshot) {
            exerciseDef = match.exerciseSnapshot;
            break;
          }
        }
      }
    }

    if (!exerciseDef) throw new Error("Ejercicio no encontrado en catálogo ni en histórico.");

    const analyticalType = storage.getAnalyticalType(exerciseDef.type);

    // Agrupar bloques por WorkoutResult
    const sessions = [];

    for (const res of results) {
      if (!res.loggedBlocks) continue;

      const blocksForExercise = res.loggedBlocks.filter(b => String(b.exerciseId) === String(exerciseId));
      if (blocksForExercise.length === 0) continue;

      let sessionDate = res.performedAt || res.createdAt;

      // Filtrar por periodo si existe
      if (periodDays !== null && !isWithinPeriod(sessionDate, periodDays)) {
        continue;
      }

      let sessionVolume = 0;
      let sessionMaxLoad = 0;
      let sessionMax1RM = 0;
      let sessionMaxDistance = 0;
      let totalReps = 0;
      let hasValidData = false;

      blocksForExercise.forEach(block => {
        if (!block.sets) return;
        block.sets.forEach(set => {
          // Ignorar series incompletas, vacías, o con repeticiones 0
          if (set.completed === false) return;

          if (analyticalType === 'strength') {
            const w = Number(set.weight);
            const r = Number(set.reps);
            if (isNaN(w) || isNaN(r) || r <= 0 || w < 0) return;

            const norm = storage.normalizeUnit(w, set.unit || 'kg', 'strength');
            if (norm.value === null) return; // Incompatible

            const weightKg = norm.value;
            sessionVolume += (weightKg * r);
            totalReps += r;
            if (weightKg > sessionMaxLoad) sessionMaxLoad = weightKg;

            if (r >= 1 && r <= 10 && weightKg > 0) {
              const estimated1RM = weightKg * (36 / (37 - r));
              if (estimated1RM > sessionMax1RM) sessionMax1RM = estimated1RM;
            }
            hasValidData = true;
          } else if (analyticalType === 'duration') {
            const t = Number(set.time);
            if (isNaN(t) || t <= 0) return;
            const norm = storage.normalizeUnit(t, set.unit || 's', 'duration');
            if (norm.value !== null) {
              sessionVolume += norm.value;
              hasValidData = true;
            }
          } else if (analyticalType === 'distance') {
            const d = Number(set.distance);
            if (isNaN(d) || d <= 0) return;
            const norm = storage.normalizeUnit(d, set.unit || 'm', 'distance');
            if (norm.value !== null) {
              sessionVolume += norm.value;
              if (norm.value > sessionMaxDistance) sessionMaxDistance = norm.value;
              hasValidData = true;
            }
          }
        });
      });

      if (hasValidData) {
        sessions.push({
          resultId: res.id,
          date: sessionDate,
          rpe: res.feedbackRpe || null,
          volume: sessionVolume,
          maxLoad: sessionMaxLoad,
          max1RM: sessionMax1RM,
          maxDistance: sessionMaxDistance,
          totalReps: totalReps
        });
      }
    }

    // Ordenar cronológicamente (ascendente)
    sessions.sort((a, b) => new Date(a.date) - new Date(b.date));

    // Generar history con variaciones
    const history = sessions.map((s, idx) => {
      let prev = idx > 0 ? sessions[idx - 1] : null;
      let varVolume = prev ? s.volume - prev.volume : null;
      let pctVolume = (prev && prev.volume > 0) ? (varVolume / prev.volume) * 100 : null;

      let var1RM = prev ? s.max1RM - prev.max1RM : null;
      let pct1RM = (prev && prev.max1RM > 0) ? (var1RM / prev.max1RM) * 100 : null;

      return {
        ...s,
        varVolume,
        pctVolume,
        var1RM,
        pct1RM
      };
    });

    // Calcular Records con Contexto
    let prMaxLoad = { value: 0, date: null, resultId: null };
    let prMax1RM = { value: 0, date: null, resultId: null };
    let prMaxVolume = { value: 0, date: null, resultId: null };
    let prMaxDistance = { value: 0, date: null, resultId: null };

    sessions.forEach(s => {
      if (s.maxLoad > prMaxLoad.value) prMaxLoad = { value: s.maxLoad, date: s.date, resultId: s.resultId };
      if (s.max1RM > prMax1RM.value) prMax1RM = { value: s.max1RM, date: s.date, resultId: s.resultId };
      if (s.volume > prMaxVolume.value) prMaxVolume = { value: s.volume, date: s.date, resultId: s.resultId };
      if (s.maxDistance > prMaxDistance.value) prMaxDistance = { value: s.maxDistance, date: s.date, resultId: s.resultId };
    });

    return {
      exerciseDef,
      analyticalType,
      history,
      records: {
        maxLoad: prMaxLoad,
        max1RM: prMax1RM,
        maxVolume: prMaxVolume,
        maxDistance: prMaxDistance
      }
    };
  },

  getClientPersonalRecords: async (clientId) => {
    // Mismo motivo que en getExerciseAnalytics: el filtro por clientId tiene
    // que ir en la consulta, no aplicarse después en memoria.
    const orgId = sessionService.getOrgId();
    const results = orgId
      ? (await firestoreService.getDocumentsByQuery('workout_results', [
          { field: 'orgId', op: '==', value: orgId },
          { field: 'clientId', op: '==', value: String(clientId) }
        ])).filter(r => r.status === 'completed' || r.status === 'submitted')
      : [];

    const executedExerciseIds = new Set();
    results.forEach(r => {
      if (r.loggedBlocks) {
        r.loggedBlocks.forEach(b => executedExerciseIds.add(b.exerciseId));
      }
    });

    const prs = [];
    for (const exId of executedExerciseIds) {
      try {
        const analytics = await storage.getExerciseAnalytics(clientId, exId);
        if (analytics.history.length > 0) {
          prs.push({
            exerciseId: exId,
            exerciseName: analytics.exerciseDef.name,
            analyticalType: analytics.analyticalType,
            records: analytics.records
          });
        }
      } catch (err) {
        // Ignorar ejercicios rotos en este resumen
      }
    }
    return prs;
  },

  // ── FASE 11: CALENDARIO Y PLANIFICACIÓN GLOBAL ──

  // Opciones extra (pantalla Hoy): clients = fichas ya cargadas (evita
  // pedirlas otra vez) e includeCoachInfo = false para no listar usuarios.
  getCalendarEvents: async ({ startDate, endDate, clientId = null, statuses = null, includeProgramMilestones = false, clients: preloadedClients = null, includeCoachInfo = true }) => {
    const startStr = startDate.split('T')[0];
    const endStr = endDate.split('T')[0];

    const isDateInRange = (dateStr) => {
      if (!dateStr) return false;
      const d = dateStr.split('T')[0];
      return d >= startStr && d <= endStr;
    };

    let events = [];
    // getClients ya aplica el alcance por rol (owner ve todos, coach solo los
    // suyos) y consulta filtrando en Firestore, no en memoria.
    const clients = preloadedClients || await storage.getClients();
    // Los clientes se guardan con firstName/lastName; no existe campo "name",
    // así que esto devolvía siempre "Cliente Desconocido".
    const getClientName = (cId) => {
      const c = clients.find(cl => String(cl.id) === String(cId));
      if (!c) return 'Cliente Desconocido';
      const full = `${c.firstName || ''} ${c.lastName || ''}`.trim();
      return full || 'Cliente Desconocido';
    };

    // ── Alcance por rol ──
    // owner  -> todos los clientes de la organización
    // coach  -> solo los clientes que tenga asignados
    // client -> solo su propia ficha
    // Se calcula SIEMPRE, también cuando llega un clientId explícito: así un
    // coach no puede ver la agenda de un cliente que no es suyo pasando su id.
    const role = sessionService.getRole();

    // "clients" ya viene acotado por rol desde getClients(); aquí solo se
    // estrecha más si se pide un cliente concreto.
    let visibles = clients;
    if (clientId) {
      visibles = visibles.filter(c => String(c.id) === String(clientId));
    }
    const allowedIds = new Set(visibles.map(c => String(c.id)));
    const isAllowed = (cId) => allowedIds.has(String(cId));

    // Cuando la agenda es la de un único deportista (su propio portal, o la
    // pestaña de calendario de una ficha) el clientId tiene que viajar en la
    // query, no aplicarse en memoria: las reglas de Firestore rechazan que un
    // cliente liste las asignaciones de toda la organización, y esa negación
    // tumbaba la carga entera dejando el calendario vacío.
    const scopedIds = [...allowedIds];
    // Con varios deportistas se pide solo el tramo de fechas (rangeField),
    // no la colección entera de la organización.
    const fetchScoped = async (coll, rangeField = null, from = null, to = null) => {
      if (scopedIds.length === 0) return [];
      if (scopedIds.length > 1) {
        return rangeField ? getOrgDocsInRange(coll, rangeField, from, to) : getCollection(coll);
      }

      const orgId = sessionService.getOrgId();
      if (!orgId) return [];
      return firestoreService.getDocumentsByQuery(coll, [
        { field: 'orgId', op: '==', value: orgId },
        { field: 'clientId', op: '==', value: scopedIds[0] }
      ]);
    };

    // Datos del entrenador de cada cliente, para pintar y agrupar en la vista
    // del owner. Solo el owner puede listar /users (ver firestore.rules), así
    // que para el resto de roles nos limitamos al id, sin resolver el nombre.
    let coaches = [];
    if (role === 'owner' && includeCoachInfo) {
      try {
        coaches = await firestoreService.getDocumentsByQuery('users', [
          { field: 'organizationId', op: '==', value: sessionService.getOrgId() }
        ]);
      } catch (err) {
        console.error('No se pudo cargar el listado de entrenadores:', err);
      }
    }
    const getCoachInfo = (cId) => {
      const c = clients.find(cl => String(cl.id) === String(cId));
      if (!c || !c.coachId) return { coachId: null, coachName: 'Sin entrenador' };
      const u = coaches.find(x => String(x.uid || x.id) === String(c.coachId));
      return {
        coachId: String(c.coachId),
        coachName: u ? (u.fullName || u.email || 'Entrenador') : 'Entrenador'
      };
    };

    // 1. Extraer Workout Assignments (y, a la vez, los resultados del tramo:
    // sesiones libres y RPE de las completadas). Los resultados se piden con
    // una semana de margen por los lados: una sesión se puede hacer (o
    // empezar en borrador) unos días antes o después de su fecha.
    const [assignmentsRaw, resultsRaw] = await Promise.all([
      fetchScoped('workout_assignments', 'scheduledAt', startStr, endStr),
      fetchScoped('workout_results', 'createdAt', addDays(startStr, -7), `${addDays(endStr, 7)}\uf8ff`)
    ]);
    const resultByAssignment = new Map();
    resultsRaw.forEach(r => {
      const aId = r.assignmentId || r.workoutAssignmentId;
      if (aId) resultByAssignment.set(String(aId), r);
    });
    let workoutAssignments = assignmentsRaw.filter(wa => isAllowed(wa.clientId));
    if (statuses && statuses.length > 0) {
      workoutAssignments = workoutAssignments.filter(wa => statuses.includes(wa.status));
    }

    workoutAssignments.forEach(wa => {
      // Una asignación sin fecha no debe reventar la carga del calendario.
      if (!wa.scheduledAt) return;
      const scheduledDate = wa.scheduledAt.split('T')[0];
      if (isDateInRange(scheduledDate)) {
        events.push({
          id: `wa-${wa.id}`,
          type: 'workout',
          date: scheduledDate,
          title: wa.plannedSnapshot?.name || 'Entrenamiento',
          kind: sessionKind(wa.plannedSnapshot?.blocks, wa.plannedSnapshot?.kindOverride),
          clientId: wa.clientId,
          clientName: getClientName(wa.clientId),
          ...getCoachInfo(wa.clientId),
          status: wa.status,
          assignmentId: wa.id,
          scheduledAt: scheduledDate,
          rpe: resultByAssignment.get(String(wa.id))?.feedbackRpe ?? null,
          resultId: resultByAssignment.get(String(wa.id))?.id ?? null,
          cancelReason: wa.cancelReason || '',
          programAssignmentId: wa.programAssignmentId || null,
          teamAssignmentId: wa.teamAssignmentId || null,
          teamSessionId: wa.teamSessionId || null,
          teamGroupId: wa.teamGroupId || null,
          teamChanged: wa.teamChanged || null,
          teamDate: wa.teamDate || null
        });
      }
    });

    // 2. Extraer Free Sessions (Desde WorkoutResults)
    const workoutResults = resultsRaw.filter(wr => isAllowed(wr.clientId));
    const freeSessions = workoutResults.filter(wr => wr.workoutAssignmentId === null);
    freeSessions.forEach(fs => {
      const performedDate = (fs.performedAt || fs.createdAt).split('T')[0];
      if (isDateInRange(performedDate)) {
        events.push({
          id: `fs-${fs.id}`,
          type: 'free_session',
          date: performedDate,
          title: fs.freeSessionTitle || 'Sesión Libre',
          clientId: fs.clientId,
          clientName: getClientName(fs.clientId),
          ...getCoachInfo(fs.clientId),
          status: fs.status,
          resultId: fs.id,
          rpe: fs.feedbackRpe ?? null
        });
      }
    });

    // 3. Extraer Hitos de Programas (Si se solicita)
    if (includeProgramMilestones) {
      let programAssignments = await fetchScoped('program_assignments');
      programAssignments = programAssignments.filter(pa => isAllowed(pa.clientId));

      for (const pa of programAssignments) {
        if (!pa.scheduledAt) continue;
        const startDate = pa.scheduledAt.split('T')[0];

        // Inferir End Date
        let endDateStr = startDate;
        let durationWeeks = 1;

        if (pa.plannedSnapshot && pa.plannedSnapshot.durationWeeks) {
          durationWeeks = pa.plannedSnapshot.durationWeeks;
        } else if (pa.programId) {
          const progs = await getCollection('programs');
          const p = progs.find(x => x.id === pa.programId);
          if (p && p.durationWeeks) durationWeeks = p.durationWeeks;
        }

        const eDate = new Date(startDate);
        eDate.setDate(eDate.getDate() + (durationWeeks * 7) - 1);
        endDateStr = eDate.toISOString().split('T')[0];

        const programTitle = pa.plannedSnapshot?.name || 'Programa';

        if (isDateInRange(startDate)) {
          events.push({
            id: `pa-start-${pa.id}`,
            type: 'program_start',
            date: startDate,
            title: `[INICIO] ${programTitle}`,
            clientId: pa.clientId,
            clientName: getClientName(pa.clientId),
            ...getCoachInfo(pa.clientId),
            programId: pa.programId,
            programAssignmentId: pa.id
          });
        }

        if (isDateInRange(endDateStr)) {
          events.push({
            id: `pa-end-${pa.id}`,
            type: 'program_end',
            date: endDateStr,
            title: `[FIN] ${programTitle}`,
            clientId: pa.clientId,
            clientName: getClientName(pa.clientId),
            ...getCoachInfo(pa.clientId),
            programId: pa.programId,
            programAssignmentId: pa.id
          });
        }
      }
    }

    // Ordenar de forma determinista (fecha asc, tipo, id)
    events.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      if (a.type !== b.type) return a.type.localeCompare(b.type);
      return a.id.localeCompare(b.id);
    });

    return events;
  },

  // Devuelve { oldDate, oldStatus } para poder deshacer el cambio.
  rescheduleWorkoutAssignment: async (assignmentId, newDateStr, opts = {}) => {
    return rescheduleAssignmentTx(assignmentId, newDateStr, undefined, opts);
  },

  // Cancelar / reactivar: no se borra nada (ver domainWrites.js). El
  // progreso del programa se recalcula porque las canceladas no cuentan.
  cancelWorkoutAssignment: async (assignmentId, reason = '', opts = {}) => {
    const a = await cancelAssignmentTx(assignmentId, reason, opts);
    if (a?.programAssignmentId) {
      await storage.updateAssignmentProgress(a.programAssignmentId).catch(err => console.error(err));
    }
    return true;
  },

  // ¿Tiene datos apuntados por el deportista? Se busca un resultado ligado a
  // la asignación (los antiguos pueden llevar solo `workoutAssignmentId`), no
  // se mira solo el estado.
  hasResultForAssignment: async (assignmentId) => {
    const orgId = sessionService.getOrgId();
    if (!orgId) throw new Error('No active organization');
    const found = await Promise.all(['assignmentId', 'workoutAssignmentId'].map(field =>
      firestoreService.getDocumentsByQuery('workout_results', [
        { field: 'orgId', op: '==', value: orgId },
        { field, op: '==', value: String(assignmentId) }
      ])));
    return found.some(list => list.length > 0);
  },

  // Borrar del todo una sesión sin datos apuntados (no se puede deshacer).
  deleteWorkoutAssignment: async (assignmentId) => {
    if (await storage.hasResultForAssignment(assignmentId)) throw sessionHasResultsError();
    const a = await deleteAssignmentTx(assignmentId);
    if (a?.programAssignmentId) {
      await storage.updateAssignmentProgress(a.programAssignmentId).catch(err => console.error(err));
    }
    return true;
  },

  reactivateWorkoutAssignment: async (assignmentId) => {
    const a = await reactivateAssignmentTx(assignmentId);
    if (a?.programAssignmentId) {
      await storage.updateAssignmentProgress(a.programAssignmentId).catch(err => console.error(err));
    }
    return true;
  }
};

// ── CAPABILITIES WRAPPING DE SEGURIDAD PARA EL ROL CLIENTE ──
const coachOnlyMethods = [
  'saveEntity', 'deleteEntity', 'saveExercise', 'deleteExercise', 'migrateExerciseKinds', 'setExercisesTrackLoads',
  'saveClient', 'deleteClient', 'saveAnamnesis', 'saveTestDefinition', 'createTestDefinition', 'addJumpTests',
  'saveClientMark', 'deleteClientMark', 'saveBodyWeight', 'deleteBodyWeight',
  'saveWorkout', 'deleteWorkout', 'saveProgram', 'deleteProgram',
  'saveProgramAssignment', 'deleteProgramAssignment', 'savePrivateNote',
  'deletePrivateNote', 'revertMissedAssignment', 'saveWorkoutFeedback', 'markWorkoutResultReviewed',
  'rescheduleWorkoutAssignment', 'cancelWorkoutAssignment', 'reactivateWorkoutAssignment',
  'deleteWorkoutAssignment', 'hasResultForAssignment'
];

const checkCoachPermission = () => {
  if (sessionService.getRole() === 'client') {
    throw new Error("Permiso denegado: Tu rol de deportista no tiene privilegios para realizar esta acción.");
  }
};

// Interceptar las llamadas para aplicar la política
coachOnlyMethods.forEach(method => {
  if (typeof storage[method] === 'function') {
    const original = storage[method];
    storage[method] = async (...args) => {
      checkCoachPermission();
      return original.apply(storage, args);
    };
  }
});

export default storage;
