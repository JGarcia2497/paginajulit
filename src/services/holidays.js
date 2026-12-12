// Festivos de la organización (Ajustes › Catálogos › Festivos).
// Colección holidays, un documento por día: id "{orgId}_{AAAA-MM-DD}", así
// la precarga nunca duplica un día que ya exista (ver firestore.rules).
import { firestoreService } from './firestoreService';
import { sessionService } from './session';

export const HOLIDAY_TYPES = [
  { id: 'nacional', label: 'Nacional' },
  { id: 'autonomico', label: 'Autonómico' },
  { id: 'local', label: 'Local' },
];

export const holidayTypeLabel = (id) => HOLIDAY_TYPES.find(t => t.id === id)?.label || id;

// Precarga: diciembre de 2026 y 2027 (Gipuzkoa). San Sebastián y San
// Ignacio, locales y pendientes de confirmar.
export const DEFAULT_HOLIDAYS = [
  { date: '2026-12-08', name: 'Inmaculada Concepción', type: 'nacional' },
  { date: '2026-12-25', name: 'Navidad', type: 'nacional' },
  { date: '2027-01-01', name: 'Año Nuevo', type: 'nacional' },
  { date: '2027-01-06', name: 'Epifanía del Señor (Reyes)', type: 'nacional' },
  { date: '2027-01-20', name: 'San Sebastián', type: 'local', tentative: true },
  { date: '2027-03-25', name: 'Jueves Santo', type: 'autonomico' },
  { date: '2027-03-26', name: 'Viernes Santo', type: 'nacional' },
  { date: '2027-03-29', name: 'Lunes de Pascua', type: 'autonomico' },
  { date: '2027-05-01', name: 'Fiesta del Trabajo', type: 'nacional' },
  { date: '2027-07-31', name: 'San Ignacio de Loyola', type: 'local', tentative: true },
  { date: '2027-10-07', name: 'Festivo autonómico', type: 'autonomico' },
  { date: '2027-10-12', name: 'Fiesta Nacional de España', type: 'nacional' },
  { date: '2027-11-01', name: 'Todos los Santos', type: 'nacional' },
  { date: '2027-12-06', name: 'Día de la Constitución', type: 'nacional' },
  { date: '2027-12-08', name: 'Inmaculada Concepción', type: 'nacional' },
  { date: '2027-12-25', name: 'Navidad', type: 'nacional' },
];

const SEED_VERSION = 1;
const holidayId = (orgId, date) => `${orgId}_${date}`;
const seedMarkerId = (orgId) => `holidaysSeed-${orgId}`;

export async function getHolidays() {
  const orgId = sessionService.getOrgId();
  if (!orgId) return [];
  const list = await firestoreService.getDocumentsByQuery('holidays', [
    { field: 'orgId', op: '==', value: orgId }
  ]);
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

/** Guarda un festivo. Si cambia la fecha, se borra el del día anterior. */
export async function saveHoliday({ date, name, type, tentative }, previousDate = null) {
  const orgId = sessionService.getOrgId();
  if (!orgId) throw new Error('No hay organización activa.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Elige una fecha.');
  if (!name?.trim()) throw new Error('Escribe el nombre del festivo.');
  const data = {
    orgId,
    date,
    name: name.trim().slice(0, 80),
    type: HOLIDAY_TYPES.some(t => t.id === type) ? type : 'nacional',
    tentative: !!tentative,
    updatedAt: new Date().toISOString(),
    updatedBy: sessionService.getUserId() || '',
  };
  await firestoreService.setDocument('holidays', holidayId(orgId, date), data, false);
  if (previousDate && previousDate !== date) {
    await firestoreService.deleteDocument('holidays', holidayId(orgId, previousDate));
  }
  return data;
}

export async function deleteHoliday(date) {
  const orgId = sessionService.getOrgId();
  await firestoreService.deleteDocument('holidays', holidayId(orgId, date));
}

/** Añade los festivos de la precarga que falten (sin tocar ni duplicar los
 *  que ya hay). Devuelve cuántos se han añadido. */
export async function addDefaultHolidays(existing = null) {
  const current = existing || await getHolidays();
  const have = new Set(current.map(h => h.date));
  const missing = DEFAULT_HOLIDAYS.filter(h => !have.has(h.date));
  for (const h of missing) await saveHoliday(h);
  return missing.length;
}

/** Precarga automática, una sola vez por organización (queda una marca en
 *  settings). Solo entrenador u owner. Si luego se borran festivos a mano,
 *  no vuelven solos: para eso está el botón del catálogo. */
export async function seedHolidaysOnce(existing) {
  const role = sessionService.getRole();
  const orgId = sessionService.getOrgId();
  if (!orgId || (role !== 'owner' && role !== 'coach')) return 0;
  const marker = await firestoreService.getDocument('settings', seedMarkerId(orgId));
  if (marker?.version >= SEED_VERSION) return 0;
  const added = await addDefaultHolidays(existing);
  await firestoreService.setDocument('settings', seedMarkerId(orgId), {
    version: SEED_VERSION, orgId, seededAt: new Date().toISOString()
  });
  return added;
}
