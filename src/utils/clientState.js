/* Estado del cliente (fase 11): Activo, En pausa o Baja. Campo
   `clientState` de la ficha; si no existe, cuenta como Activo. No cambia el
   acceso del deportista a su portal: solo decide qué se enseña al entrenador
   (Clientes, Hoy y Agenda). */
export const CLIENT_STATES = [
  { value: 'active', label: 'Activo' },
  { value: 'paused', label: 'En pausa' },
  { value: 'left', label: 'Baja' },
];

export const clientStateOf = (c) => (c?.clientState === 'paused' || c?.clientState === 'left' ? c.clientState : 'active');
export const clientStateLabel = (c) => CLIENT_STATES.find(s => s.value === clientStateOf(c))?.label || 'Activo';

/* ¿Sale en el calendario, los contadores y las tarjetas de Hoy? */
export const isTrackedClient = (c) => !!c && clientStateOf(c) === 'active';
