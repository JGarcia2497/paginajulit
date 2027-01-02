# CLAUDE.md

Guía para trabajar en este repositorio. Léela antes de tocar nada.

## Qué es

Julit: web de entrenamiento para un entrenador (owner) y sus deportistas.
React 19 + Vite + Firebase (Authentication y Cloud Firestore). Interfaz,
comentarios, mensajes y commits **en español**. El usuario no es técnico:
explícale las cosas sin jerga.

Roles (campo `role` en `users/{uid}`):
- `owner`: todo; el email de `src/config/roles.js` (`OWNER_EMAILS`), que debe
  coincidir con `isBootstrapOwner()` en `firestore.rules`.
- `coach`: solo las fichas con `clients.coachId == su uid`.
- `client`: el deportista; solo sus datos (`users.clientId` ↔ `clients.linkedUserId`).
  Al registrarse queda `status: 'pending_assignment'` hasta aceptar una
  invitación o que el owner lo vincule en Usuarios.

## Cómo se trabaja aquí

- **Los cambios van directos a `main`** (commit y push), sin ramas ni pull
  requests, salvo que el usuario pida otra cosa. Un commit por tarea, con
  mensaje en español que explique el porqué.
- Antes de cada commit: `npm run build` sin errores y probar el cambio en
  local con emuladores (ver abajo). Si tocas `firestore.rules`, añade tests
  y pasa `npm run test:rules`.
- `docs/guia-estilo.md` son las normas de diseño (densidad, color, rejillas,
  vocabulario, componentes que se reutilizan). Léela antes de tocar la
  interfaz y repásala antes de cada commit.
- `docs/auditoria.md` es la auditoría con el plan de mejoras (C1..C3, I1..I10,
  M1..M16). Cuando arregles un punto, cítalo en el commit.

## Despliegue

| Qué | Cómo |
|---|---|
| Web | Automática con GitHub Actions: `.github/workflows/deploy.yml` publica en GitHub Pages en cada push a `main` (base `/paginajulit/`). |
| Reglas e índices de Firestore | GitHub Actions: `.github/workflows/firebase-deploy.yml` (`firebase deploy --only firestore:rules,firestore:indexes --project julit-7df90`) al cambiar `firestore.rules` o `firestore.indexes.json`, o a mano. Usa el secreto `FIREBASE_SERVICE_ACCOUNT_JULIT_7DF90`. Si falla o no existe el secreto, se publican a mano: Firebase Console → Firestore → Reglas → pegar `firestore.rules` → Publicar. |
| Cloud Functions | **No se usan ni se publican.** El proyecto está (o va a estar) en el plan gratuito Spark. |

Ojo con el orden: la web se publica sola en cuanto llega a `main`. Si un
cambio de la web necesita reglas nuevas, las reglas tienen que estar
publicadas a la vez o antes; si no, esa parte falla en producción.

## Sin Cloud Functions

No añadas Cloud Functions ni nada que necesite el plan Blaze (Storage,
funciones, extensiones de pago...). Todo se escribe desde la web y la
seguridad va en `firestore.rules`:
- Invitaciones: `src/services/invitations.js`. El id de
  `client_invitations/{id}` es el SHA-256 del token del enlace. Aceptar es una
  transacción (invitación + `users` + `clients`) que las reglas validan con
  `getAfter()`.
- Asignar, reprogramar y guardar resultados: `src/services/domainWrites.js`,
  en transacciones con control de versión y entrada en `audit_logs`.
- `functions/` se queda en el repo solo como referencia; no está en
  `firebase.json`.

## Estructura

- `src/App.jsx`: rutas. HashRouter (las URL llevan `#/`). Portal del
  deportista en `/client`; menú del entrenador (`Navbar.jsx`, en móvil barra
  inferior con "Más"): `/coach/today` (Hoy, la de entrada),
  `/coach/clients`, `/coach/schedule`, `/coach/workouts/sessions` y
  `/coach/workouts/programs` (`TrainingSection`), `/coach/exercises` y
  `/coach/settings/{users,profile,catalogs}` (`components/settings/`).
  Las rutas antiguas (`/coach/library`, `/coach/users`) redirigen. Dentro de
  rutas con `*` usa siempre rutas absolutas en `Navigate` y `NavLink`.
  Cada pantalla se carga con `React.lazy`, dentro de un `ErrorBoundary`.
- Botón atrás del navegador (fase 19 · parte 3), toda la web del entrenador:
  - El router es `createHashRouter` con una sola ruta (`main.jsx`; las de verdad siguen en `App.jsx`), para poder usar `useBlocker`. Todo pasa por `hooks/useBrowserBack.js`, que se monta una vez en `CoachAppLayout`: atrás cierra la ventana de encima, pide confirmación si hay cambios sin guardar (también al cambiar de pestaña: no llames aparte a `confirmDiscardUnsaved()` antes de navegar) y recupera la posición de la página (por `location.key`; una lista con scroll propio lleva `data-scroll="nombre"`).
  - Constructores con ruta: `/coach/workouts/{sessions,cycles,programs}/new` y `/<id>/edit`, con `hooks/useBuilderRoute.js`. La lista sigue montada debajo. Guardar o salir vuelve a la pantalla de la que se vino y adelante no lo reabre (`utils/navHistory.js`). `?nueva=1` redirige a `/new`. El constructor sobre la copia de una sesión (`SessionCopyEditor`) no tiene ruta: atrás lo cierra como una ventana.
  - Ventanas: con `overlayCloseProps()` ya responden a atrás; las que no tienen fondo oscuro (menús flotantes, formularios a pantalla completa) llaman a `hooks/useBackClose.js`.
  - Filtros, búsqueda, grupo y orden de una lista: `hooks/useViewState.js` en vez de `useState` (duran lo que la pestaña del navegador; se borran al cerrar sesión). La fecha del calendario va con `perEntry`: solo se recupera con atrás y adelante. Las pestañas (ficha, Ajustes, Catálogos) son pasos: nunca `replace`. El orden de las flechas ‹ › de la ficha viaja en el `state` del historial.
- Lista de sesiones (fase 16-17 · parte 3): `SessionTable` (una tabla, filas de 31 px; en el móvil dos líneas por sesión; a 1280×550 se ven 12) con la vista de tarjetas como opción (`julit.sesiones.vistaLista`). Los grupos se filtran con `ui/GroupChips` (una sola fila; los que no caben, en "Más"; menú con scroll propio), alimentado por `buildFolderSections`. El panel lateral `WorkoutFolders` queda solo en Ciclos y Programas.
- Marcar en las listas de Entrenamientos (fase 18): `hooks/useRowSelection.js`, común a Sesiones, Ciclos y Programas, en lista y en tarjetas. Solo el nombre abre; el resto de la fila o tarjeta la marca (Mayús + clic, el tramo). Los menús que se abren encima de una lista así llevan una capa (`gch__shield`; `shield` en `FilterSelect`) que recoge el clic que los cierra.
- Duplicar sesiones (fase 18): una o varias, con `duplicateWorkouts` de `WorkoutManager` (de la última a la primera, para que `createdAt` conserve el orden). Las copias salen arriba (`fresh`) hasta que cambia un filtro o el orden. La fecha de creación, siempre dd/mm/aaaa.
- Catálogos (categorías de ejercicios, tests, grupos/etiquetas): se
  gestionan en Ajustes → Catálogos; el resto de pantallas enlaza allí con
  `catalogPath()` de `src/utils/catalogLinks.js`. Excepción: las categorías
  de ejercicios se gestionan con `ExerciseCategoryManager` (rejilla de
  tarjetas desplegables), que Ejercicios y el constructor abren como ventana
  y Ajustes → Catálogos muestra dentro de la página (mismo componente).
- Tipo de ejercicio (fase 8): `kind` = `strength` | `cardio` y, en los de
  cardio, `cardioMetrics` (qué se puede prescribir). Sin `kind` cuenta como
  Fuerza. El `type` antiguo (Weight/Reps, Time, Distance) se conserva para la
  analítica. Todo en `src/utils/exerciseTypes.js`.
- Favoritos de ejercicios: de cada entrenador, en `users/{uid}.favoriteExerciseIds`
  (hook `useExerciseFavorites`). Color de cada categoría: `categoryColor()` de
  `src/utils/categoryColors.js`.
- Ventanas anchas (hasta 1160 px, pantalla completa en el móvil): clase
  `modal--wide` junto a `el__modal` o `gc__modal`.
- Filtros de Categoría/Subcategoría: `ui/FilterSelect.jsx` (desplegable con
  buscador) con las opciones de `utils/categoryFilterOptions.js`. Categoría
  con su subcategorías debajo: `ui/CategoryMark.jsx` (barrita del color).
- Hoy y Agenda (fase 7c): un solo calendario, `calendar/TeamCalendar.jsx` (+ `PlannerView`, `CardsView`, `calendarRange.js`, `TeamCalendar.css`). Dos vistas ("Clientes", antes Planificador, y "Calendario", antes Tarjetas; por dentro siguen siendo `planner` y `cards`) y tres rangos (3 días, 7 días lunes–domingo, Mes), barra de controles con `SegmentedControl size="sm"`, filtros de grupo y cliente, festivos, leyenda, menú de sesión (`useSessionActions`) y "Asignar sesión" desde una celda vacía. Hoy lo usa con `storageKey="julit.hoy.calendario"` (7 días, Clientes); Agenda con `julit.agenda.calendario` (7 días, Calendario), `fill`, `clientFilter="select"` y `syncMissed`; arrastrar para reprogramar con Deshacer. Medidas (fase 13): en Hoy, 3 y 7 días miden 320 px con scroll propio (`ui/ScrollShadow`, sombra abajo si queda más); en Mes el alto lo calcula el CSS (`100dvh` menos `--tm-top`, que mide `TeamCalendar`) para que el mes entero quepa sin scroll, y `CardsView` mide cuántas líneas caben por casilla (`MONTH` tiene que coincidir con el CSS). "Próximas semanas" (`WeeksTracker`) desapareció: es la vista Clientes en Mes. `SegmentedControl`: opción activa rellena de `--accent` con texto blanco.
- Tarjetas de Hoy (fase 13): mosaico de alto fijo bajo el calendario (Por revisar, Hoy entrenan, Molestias, Perdidas, Adherencia). `TodayDashboard` arma una lista `cards` (título, estado, `items`, `keyOf`, `row`) y con ella se pintan la tarjeta (`TodayCard`) y su ventana ampliada (`TodayCardWindow`), las dos de `today/TodayCards.jsx`; las filas están en `today/TodayRows.jsx`. Una tarjeta nueva es un objeto más en esa lista y su `grid-area` en `Today.css`. Ya no hay plegado ni "Ver todas".
- Borrar sesiones (fase 13): opción "Borrar sesión" del menú de sesión (`DeleteSessionDialog`), solo en programadas, perdidas y canceladas. `storage.deleteWorkoutAssignment` busca antes un resultado ligado (`hasResultForAssignment`); si lo hay, no borra y la ventana ofrece cancelarla. El borrado va en `deleteAssignmentTx` (deja `WORKOUT_ASSIGNMENT_DELETED` en `audit_logs`) y recalcula el progreso del programa. No se puede deshacer. `onChanged({ deletedId })` la quita ya de la pantalla mientras se recarga.
- Estado del cliente (fase 11): campo `clients.clientState` = `active` | `paused` | `left` (sin campo = Activo; `utils/clientState.js`). Lo cambian owner y coach (regla `validClientState()` en `firestore.rules`, con tests); el deportista no. Se cambia en "Editar perfil" y en el menú "…" de la ficha; pasar a En pausa o Baja abre `ClientStateDialog` (avisa de las sesiones por delante y deja dejarlas o cancelarlas con `storage.cancelWorkoutAssignment`). Chip gris `ui/ClientStateChip` (ficha, tarjetas y lista de Clientes). Filtro "Estado" en Clientes (por defecto Todos, se recuerda en `julit.clientes.estado`); la barrita de cada tarjeta/fila es del color del estado (`--state-active/paused/left`) y En pausa y Baja se apagan (fondo gris, avatar gris). Hoy y Agenda solo cargan clientes Activos (`isTrackedClient`). No confundir con el antiguo `clients.status`. Las clases de las tarjetas del calendario son `tcv__*` (las `cv__*` son de ClientListViews).
- Mensajes por WhatsApp y email (fase 11 · parte 2, sin enviar nada solo): plantillas editables en Ajustes → Catálogos → "Plantillas de mensaje" (`settings/MessageTemplatesEditor.jsx`; colección `message_templates/{orgId}`, solo coach/owner; textos con {nombre} {sesión} {día}; lógica en `utils/messages.js`, hook `useMessageTemplates`). Botones `ui/MessageButtons.jsx` (WhatsApp abre `wa.me` con el teléfono de `clients.phone`, sin prefijo se añade +34; Email abre `mailto`). Salen en la cabecera de la ficha (Mensaje libre), en las filas de Perdidas de Hoy (Sesión perdida), en el aviso "Sin sesiones · Asignar" de la vista Clientes (compactos, solo iconos) y tras asignar una sesión (botón "Avisar" del aviso → `NotifyAssignedHost`, plantilla Sesión asignada). Si falta teléfono o email, el botón es un enlace punteado a la valoración y dice "Falta el teléfono · Completar".
- Objetivos medibles (fase 12 · parte 1): reutiliza la colección `client_goals` de la 9c (reglas y tests en `firestore.rules`; campo nuevo `achievedAt`). Tipos: `oneRm` (última Marca del ejercicio), `test` (último resultado en `test_results`), `weight` (último peso de valoraciones y check-in) y `text` = "Libre" (valor actual a mano). Lógica pura en `utils/goals.js` (`goalCurrent`, `goalProgress`, `goalReached`, `goalLine`; si la meta es menor que el inicio, el progreso y "meta alcanzada" cuentan bajar). Componentes en `components/goals/`: `GoalRow` (fila de un renglón, subgrid), `GoalFormModal` (añadir/editar; el valor inicial se propone con el dato de ese momento), `GoalsListModal` (todos, con filtro de estado) y `PortalGoals` (solo lectura, arriba de Mis Marcas en el portal). En Seguimiento, la tarjeta Objetivos enseña el texto de la valoración y hasta 3 objetivos activos (por fecha límite). Al llegar a la meta sale "Meta alcanzada" + "Marcar conseguido"; no se cambia solo.
- Línea de tiempo (fase 12 · parte 2): tarjeta al final de Seguimiento (`tracking/Timeline.jsx` + `timeline.css`; "Ver todo" abre ventana con filtro de tipo). Los hitos salen de datos que ya existen, sin copiarlos, con `buildTimeline` de `utils/timeline.js` (con tests en `test/timeline.test.js`): alta (`createdAt`), cambios de estado, inicio/fin de programa (`program_assignments`), valoraciones guardadas, tests, Marcas (récord si supera las anteriores del ejercicio), molestias y objetivos conseguidos (`achievedAt`). La tarjeta enseña los 8 más recientes de cada tipo (máx. 8 en total). Pulsar un hito abre su programa (`ProgramPreviewModal`), el PDF de la valoración, el test o las Marcas de Seguimiento, la sesión de la molestia (`AssignmentDetailModal`) o el objetivo. Los cambios de estado del cliente se guardan desde ahora en `clients.clientStateLog` (lista `{date, state}`, máx. 200, validada por `validStateLog()` en las reglas; `appendStateLog`); antes de eso no hay historial y no se inventa.
- Pantalla Clientes (9c · parte 1, 9e · parte 1): vistas Tarjetas / Lista
  (`ClientListViews.jsx`; la elegida se recuerda en `julit.clientes.vista`; ya
  no hay vista "Cargas", `TeamLoads.jsx` queda sin usar para la fase 10).
  Tarjetas de 268×96 px con chip del grupo ("Tolosa +1") y próxima sesión, y un menú de tres puntos (`CardMenu`: abrir ficha, editar, WhatsApp, email, pasar a En pausa/Reactivar, eliminar).
  Desplegable "Orden" (A-Z / Añadidos recientemente, por `createdAt`, o
  `updatedAt` si falta; se recuerda en `julit.clientes.orden`). Filtro de grupo:
  `ui/GroupTreeSelect.jsx` (árbol plegable con buscador y recuento; también con
  casillas, `multiple`, para formularios). "Organizar grupos":
  `ClientGroupManager.jsx` (ventana en Clientes y, `inline`, en Ajustes →
  Catálogos → Grupos; mover un subgrupo = arrastrarlo a otro grupo con dnd-kit). Próxima sesión, programa y adherencia de 30 días de
  cada cliente salen de `utils/clientsOverview.js` con tres consultas de la
  organización en paralelo (no una por cliente). Filtros con `FilterSelect`.
- Añadir/editar cliente (9e · parte 2): `ClientFormModal.jsx` (ventana ancha de 780 px, dos columnas, estilo `wa__*`): nombre, apellidos, email, teléfono, nacimiento, sexo, grupos (`GroupTreeSelect multiple`) y foto. Altura, peso, deporte y posición ya no se piden aquí: van en la valoración (los valores ya guardados se conservan, `saveClient` mezcla).
- Cabecera de la ficha (fase 11b, sustituye a lo siguiente en lo que choque): línea 1 flechas ‹ › + nombre + chip de estado (si no es Activo); a la derecha del nombre, en gris, "deporte · posición · edad" (solo lo que existe; la edad solo con fecha de nacimiento válida); línea 2 gris con el grupo como ruta ("Tolosa Eskubaloia › 1ª Nacional"; si está en un subgrupo no se repite su grupo; varios se separan con " · "). A la derecha: iconos redondos grises de WhatsApp y email (`MessageButtons round`; si falta el dato, icono más claro que avisa con un toast y lleva a Valoración), Volver, Editar perfil y "…". Ya no se ve el entrenador ni su desplegable (el dato `coachId` y los permisos siguen).
- Cabecera de la ficha (9c · parte 2): `PageHeader` con avatar, nombre con
  flechas ‹ › (solo si se abrió desde la lista de Clientes: `navList`, en el
  `state` del historial, guarda el orden y los filtros de esa lista; con un enlace directo no hay flechas),
  una línea de datos (edad, altura, peso, deporte, posición, grupo, entrenador; lo que no
  existe no se muestra) y, a la derecha, Volver, Editar perfil y el menú "…"
  con Eliminar. El owner cambia el entrenador con el desplegable de esa línea.
- Pestañas de la ficha (9e · parte 3): `seguimiento` (se abre aquí; sin `tab` o con el antiguo `resumen`) · `valoracion` · `historial` ("Historial y programas"; el antiguo `programas` entra aquí) (la de `chat` se quitó en la fase 14). La cabecera enseña solo edad, deporte y posición (de la última valoración), grupos y entrenador; sin altura ni peso. Lo que sigue describe la 9c, ya superada en parte:
- Pestañas de la ficha (9c · parte 3), en la URL como `?cliente=ID&tab=...`:
  `resumen` (por defecto, `ClientSummary`) · `valoracion` (`AssessmentTab` + Marcas
  1RM + Objetivos y limitantes) · `seguimiento` (control Resumen/Cargas:
  `ClientTracking` / `ClientLoads`) · `historial` (control Lista/Calendario) ·
  `programas` · `chat` (vacío por ahora). (9d) Ya no hay pestaña "Información
  personal": la cuenta de acceso y la invitación están en el menú "…" de la
  cabecera y los datos personales irán en la pestaña Valoración. Deporte y
  posición son campos de la ficha (`clients.sport`, `clients.position`). Los enlaces antiguos `?pestana=` aún
  se entienden. La pestaña "Notas Privadas" se quitó de la interfaz, pero la
  colección `private_notes` no se ha tocado ni se ha borrado ningún dato.
- Historial y programas (fase 16): `history/ClientHistory.jsx` (+ `history.css`). A 1280×550 cabe entera también con meses de 6 semanas (`usePageTop`, `--hs-top`): mídelo si tocas alturas. Calendario a la izquierda: cada sesión es una línea de 17 px con su nombre y fondo suave del estado; `fit` calcula cuántas caben (`LINE_H`/`HEAD_H` tienen que coincidir con el CSS) y el resto es "+N". Pulsar un día abre `calendar/DayPopover`; pulsar una sesión, `AssignmentDetailModal` (ahora con sus ejercicios). A la derecha, Programa actual (si hay varios activos, flechas 1/2), Próximas sesiones y Programas anteriores. El control Calendario/Lista conserva la lista antigua (`listView`).
- Ventana "Ver" de un programa (fase 16): `ProgramPreviewModal`. Con `assignment` enseña lo asignado a ese cliente (copia de cada sesión, estado, ✓ en semanas pasadas); sin él, la plantilla. Semanas en `utils/programView.js` (con tests), ejercicios con `ui/SessionBlocks` y `utils/sessionDose.js`. Solo salen los botones cuyo manejador se le pasa.
- Valoración (fase 15, sustituye a la 9d · partes 3 y 4 y a la 9e · parte 6). Datos: los apartados guardados NO cambian de identificador (`sections.personal`, `sport`, `injuries`, `goals`, `availability`, `functional`, `start`, y `quant`); en pantalla y en el PDF se agrupan en 4 partes con `PARTS` de `utils/assessments.js` (`info`, `history`, `functional`, `notes`). Campos nuevos: `functional.otherTests` y `start.correctives`. `start.biomechanical` se llama "Limitantes (resumen)". "Otros limitantes" y "Desde dónde empezamos" (`extra: true`) solo salen si ya tenían texto. Las valoraciones de la 9d con `sections.limitations` se leen con `normalizeAssessment` (copia a `start` sin tocar el original). Altura y peso se sincronizan con la ficha (`clients.height/weight`).
  - Pestaña: es un resumen de 4 tarjetas (`ValoracionTab.jsx`): Información personal y deporte, Limitantes (resumen), Objetivos a corto plazo y Correctivos; llega justo al final de la pantalla (`--vt-top`). El resto se consulta en el PDF y se edita en el formulario. La fecha, el PDF, Editar, Descargar, Anteriores y Crear/Continuar van en la línea de las pestañas (`AssessmentTabLine.jsx`). La lista de valoraciones la carga una sola vez `ClientDetail`.
  - Formulario (`AssessmentForm.jsx`): barra única de 44 px, menú de 4 partes y casillas que se reparten el alto (`af__field--grow`), sin placeholders. `options.section` y `options.field` abren una parte con el cursor en un campo. A 1280×550 ni la pestaña ni las 4 partes tienen scroll de página: mídelo si tocas alturas.
- Seguimiento de la ficha (fase 14, sustituye a la 9e · parte 4): `tracking/ClientSeguimiento.jsx` (+ `tracking.css`), la pestaña de entrada. Las tarjetas van directamente sobre el fondo (sin recuadro blanco). Orden: 1) cuatro tarjetas de 102 px en una fila (2 columnas por debajo de 1100 px, una en móvil): Objetivos, Lesiones y molestias (`InfoCard` + ventana `InfoWindow` con "Ver más"), Bienestar y Dureza del entrenamiento (`charts/SessionBars.jsx`, 10 últimas sesiones); 2) tarjeta Seguimiento (`tracking/TrackingCard.jsx`); 3) Progresión de cargas ("Ver analítica detallada" abre `ClientLoads`); 4) Línea de tiempo, siempre recogida al entrar. La adherencia de 30 días y la próxima sesión van en la línea de las pestañas (`cm__facts`). A 1280×550 se tienen que ver sin scroll las 4 tarjetas y 7 filas de Seguimiento: mídelo si tocas alturas. Pestañas de la ficha: Seguimiento · Valoración · Historial y programas (la de Chat se quitó; `tab=chat` abre Seguimiento). `ClientSummary.jsx` y `ClientTracking.jsx` ya no se usan (el segundo está borrado; su CSS lo usa `ClientLoads`).
- Asignación de equipo (fase 16-17 · parte 4): asignar a un grupo o subgrupo crea UN documento `team_assignments/{id}` (solo coach/owner; el deportista no lo lee) con sus sesiones (`sessions[sid]`: fecha, sesión, aparición de ciclo `occ`, `rev`, `snapRev`), la copia de cada sesión (`snaps`) y los excluidos por día (`excluded[sid]`). De ahí salen las copias individuales en `workout_assignments`, con id fijo `ta_{equipo}_{cliente}_{sid}` y `teamAssignmentId` (nunca `groupId`), y en los programas `program_assignments` con id `tp_{equipo}_{cliente}`. Qué crear, cambiar o quitar se decide en `utils/teamPlan.js` (puro, con tests) y lo escribe `services/teamSync.js` (`syncTeams`, repetible sin duplicar): al asignar, en `storage.saveClient` si cambian grupos o estado, al mover un subgrupo y al abrir la web como entrenador (`App.jsx`). Un cambio propio de una persona lleva `teamChanged` (`moved` | `edited` | `swapped`) y el equipo ya no lo pisa. Borrar la copia de alguien lo apunta en `excluded`. `pausedByState`: cancelada al pasar a En pausa o Baja, vuelve al reactivarse. Si lo asigna un coach, `scopeCoachId` limita el equipo a sus clientes.
- Equipos en Agenda y Hoy (fase 16-17 · parte 5): `utils/teamEvents.js` (con tests) junta las copias de un equipo, sesión y día en un evento `type: 'team'` (`calendar/TeamCard.jsx`); solo en la vista Calendario y en "Hoy entrenan". Al buscar o filtrar por un cliente salen sueltas; al filtrar por grupo, los equipos de ese grupo, sus subgrupos o su grupo. Pulsar la entrada abre `calendar/TeamSessionWindow.jsx` (jugadores con su estado, Mover, Editar sesión, Borrar), también arrastrando. La copia que alguien ha movido a otro día sale suelta. En Programas el equipo cuenta como uno (`ProgramCancelModal` acepta `teams`).
- Cambios a una sola persona (fase 16-17 · parte 6): `calendar/usePersonSession.jsx` (Cambiar por otra sesión, Editar sus ejercicios, Quitársela, Volver a la del equipo) en la ventana del equipo, el menú de sesión y `AssignmentDetailModal` (`personActions`, desde la ficha). Escriben `swapPersonSession` / `editPersonSession` / `restoreTeamSession` de `services/teamSync.js` con `changePersonSessionTx`, solo si está sin hacer. `calendar/SessionCopyEditor.jsx` monta `WorkoutBuilderView` sobre una copia (`onSaveCopy`, `copyTitle`: sin etiquetas y sin guardar la plantilla); `utils/sessionCopy.js` convierte un ciclo ya resuelto en bloques de fuerza editables.
- Bienestar y dureza por sesión (fase 14 · parte 2): el portal pregunta una vez, al abrir el entrenamiento o la sesión libre, "¿Cómo te encuentras hoy?" (`WellbeingQuestion.jsx`, se puede saltar) y lo guarda en `workout_results.wellbeing` (entero 1–5, `validWellbeing()` en las reglas). La dureza es el RPE de siempre (`feedbackRpe`); los minutos solo se piden en cardio. "Bienestar bajo" en Por revisar sale de `lowWellbeingIds` (`utils/wellness.js`: 1 o 2, o 1,5 puntos por debajo de la media de sus 5 anteriores). El check-in ya no lleva las 5 escalas (tampoco las plantillas guardadas: se quitan al leerlas); los check-ins antiguos se siguen leyendo.
- Tarjeta Seguimiento (fase 14 · parte 3): `utils/tracking.js` (`buildTrackingRows`, con tests) junta en filas las marcas de fuerza (`client_marks`), los tests (`test_results`) y el peso (valoraciones, check-in y la colección `body_weights`, añadido a mano; solo escribe el entrenador). Gráficos en `charts/TrackCharts.jsx`; añadir y editar, `tracking/TrackingFormModal.jsx`. Lo que viene de una valoración o un check-in se ve, pero se edita en su sitio. Una marca guarda el 1RM (`value`) y, si se sabe, la serie (`load`, `reps`, `rir`); las antiguas solo tienen el 1RM. `ClientMarks.jsx` queda solo para el portal (lectura).
- Marcas que salen de los entrenamientos (fase 14 · parte 4), en `utils/marks.js` con tests en `test/trainingMarks.test.js`: un ejercicio con `isTest: true` (botón "Test" del constructor; se copia al `plannedSnapshot` y al resultado, que lleva `hasTest: true`) da la marca de ese día con su mejor serie, aunque sea más baja (`effectiveMarks`, origen `test_day`; **se calcula, no se guarda**). En los demás ejercicios, `recordProposals` propone un posible récord si supera en 1 kg o más la mejor marca (o como primera marca). Aceptar, corregir o descartar guarda en `client_marks` un registro ligado (`resultId`, `dismissed`, `source` `record` | `test_day`, id `{resultId}_{exerciseId}`, obligado por las reglas) que manda sobre el cálculo; borrar una marca así es descartarla. El deportista no escribe nunca en `client_marks`. Para las marcas vigentes usa siempre `storage.getClientMarkData`, nunca `getClientMarks` a secas. Hoy pone la etiqueta "Posible récord" con `storage.getRecordResultIds`.
- Resumen de la ficha (9c · parte 4, sustituido por el Seguimiento): `ClientSummary` pide en paralelo eventos
  del calendario, resultados, marcas, tests y programas; todas las cifras salen
  de `utils/clientSummary.js` (con tests). Cada bloque se oculta si no hay
  datos. Gráficas reutilizables, en SVG propio y sin librerías, en
  `components/charts/` (`BarChart`, `LineChart`, `ActivityStrip`; el valor se ve
  al pasar el ratón, enfocar o tocar). Las barras que no son la actual usan
  `--accent-light`. Las definiciones de test llevan `comparisonDirection`
  (higher | lower | neutral, "Mejor si…" en Ajustes → Catálogos → Tests): el
  cambio en "Últimos tests" sale verde si mejora y rojo si empeora; sin campo
  cuenta como "higher".
- Objetivos y limitantes (9c · parte 5): colecciones `client_goals` y
  `client_limitations` (por cliente; solo las escribe el entrenador del cliente
  u owner, el deportista las lee; reglas y tests en `firestore.rules`). Lógica
  en `utils/goals.js` (valor actual de un objetivo de test o 1RM sale solo del
  último test o de las Marcas; peso y texto, a mano; progreso inicio → meta).
  Se gestionan en la pestaña Valoración (`ClientGoals`) y las activas salen en
  el Resumen (tarjeta "Objetivos y limitantes" y cifra "Molestias activas").
- Valoraciones (9d): `clients/{id}/assessments` (subcolección; solo entrenador
  u owner, el deportista NO las ve). Modelo y funciones en
  `utils/assessments.js`: `sections` (apartado → campos de texto libre), `quant`
  (tests del catálogo), estado `draft` | `saved`. Los apartados 1 y 2 se
  sincronizan con la ficha del cliente (`clients/{id}`). El Resumen enseña el
  texto de Objetivos y Limitantes de la última valoración (`ui/ClampText`); sin
  valoraciones usa los objetivos y limitantes de la 9c (`client_goals`,
  `client_limitations`), que siguen en la base de datos pero ya no se editan.
- Formulario de valoración (9d · parte 4; el aspecto es el de la fase 15): `assessment/AssessmentForm.jsx`, a pantalla
  completa dentro de la ficha (`assessmentForm` en `ClientDetail` sustituye a cabecera y
  pestañas). Todo texto libre; borrador autoguardado (1,2 s) en `clients/{id}/assessments`
  vía `storage.saveAssessment`; "Guardar y generar PDF" la marca `saved`, actualiza la
  ficha con los apartados 1 y 2 (`clientPatch`) y escribe los tests en `test_results`
  (la fila guarda `resultId` para no duplicar). La primera valoración copia a texto
  lo que había en anamnesis, `client_goals` y `client_limitations` (sin borrarlos).
- PDF de la valoración (9d · parte 5; desde la fase 15 sigue las 4 `PARTS`): `utils/assessmentPdf.js` (jsPDF, A4, se crea
  al ver o descargar desde lo guardado; tabla cuantitativa con los tests de la propia
  valoración; paginación "1/4"; archivo "Valoracion Nombre Apellido AAAA-MM-DD.pdf") y
  `assessment/AssessmentPdfViewer.jsx` (iframe con blob, Descargar y Cerrar). Al
  "Guardar y generar PDF" se abre la vista previa.
- `src/pages/`: acceso (Login, Register solo con `?token`, ForgotPassword,
  InvitePage).
- `src/components/`: pantallas y modales. Las grandes: `ClientManager`
  (fichas), `ClientPortal` (deportista), `WorkoutManager` +
  `WorkoutBuilderView`, `ProgramManager` + `ProgramBuilderView`,
  `GlobalCalendar`, `UserManager`, `ExerciseLibrary`, `AssessmentTab`.
- `src/services/storage.js`: casi todo el acceso a datos. Filtra por
  `orgId`/`coachId`/`clientId` en la propia consulta, porque las reglas
  rechazan las consultas que no puedan demostrar que cumplen.
- `src/services/firestoreService.js`: envoltorio fino de Firestore.
- `src/contexts/AuthProvider.jsx`: sesión, perfil `users/{uid}` en vivo y
  arranque del owner.
- `src/utils/toast.js` + `components/Toaster.jsx`: avisos. Usa
  `toast.success()` / `toast.error()`; **nunca `alert()`**. Para confirmar
  acciones destructivas se sigue usando `window.confirm()`.
- `firestore.rules` + `test/`: seguridad y sus tests.
- `scripts/`: utilidades sueltas que se ejecutan a mano.

## Comandos

```bash
npm ci
npx firebase emulators:start --only auth,firestore --project julit-mock-project
VITE_USE_FIREBASE_EMULATOR=true npm run dev   # en otra terminal
npm run build
npm run lint
npm run test:rules   # arranca el emulador de Firestore y pasa test/
```

Con emuladores el proyecto es `julit-mock-project`. El owner de pruebas se
crea registrando en el emulador de Auth el email de `OWNER_EMAILS`.

## Convenciones

- Fechas de sesión (`scheduledAt`) como `YYYY-MM-DD` local, sin hora.
- Firestore rechaza `undefined`: limpia los campos antes de guardar.
- Botones y elementos clicables deben funcionar con teclado (`<button>`, no
  `div` con `onClick`); los botones de solo icono llevan `aria-label`.
- Cada pantalla del entrenador empieza con `<PageHeader>`
  (`src/components/ui/PageHeader.jsx`): tarjeta azul claro (`--accent-soft`, el tono de la opción activa del menú) de **una sola línea de 40 px** (fase 13): título, subpestañas o buscador (`children`, p. ej. `TrainingTabs`),
  subtítulo en gris solo si es un dato (fecha, número de bloques; nunca una
  frase descriptiva) y botones (`ph__btn`, `ph__btn ph__btn--ghost`; en los
  ghost el texto va en `<span className="ph__btn-label">` y llevan `title`,
  porque en anchos pequeños se quedan solo con el icono). `ph--bar` en los
  editores a pantalla completa y `ph--two` en la ficha del cliente (dos
  líneas, 56 px como mucho). La barra superior mide `--nav-h` (48 px): úsala
  siempre en vez de alturas escritas a mano.
- Constructor de sesiones: `WorkoutBuilderView` + `components/builder/`.
  El tipo de sesión es un desplegable de la barra azul (`.bld__kind`, fase 19).
  En el panel de ejercicios (`ExercisePanel`, también en Ciclos) solo la imagen
  abre la vista previa; el resto de la tarjeta es para arrastrar.
  El ancho del panel de ejercicios se cambia con el tirador
  (`builder/PanelResizer.jsx`, 260–520 px) y se recuerda en el navegador.
  El tope real lo da `builder/usePanelWidth.js` (fase 18, también en Ciclos):
  a la derecha quedan siempre 880 px, lo que mide una fila de ejercicio con el
  nombre a 200 px. Si tocas la fila (`.bld__ex-row`), vuelve a medirla con el
  panel al máximo y con barra de scroll; por debajo de 785 px de tarjeta
  (`@container`) las casillas bajan a una segunda línea.
  `PanelResizer` es común (estilos en `builder/PanelResizer.css`): también
  lo usa Añadir/editar ejercicio (columna izquierda 320 px–60 %, clave
  `julit.ejercicio.anchoColumnaIzquierda`).
  Los tipos de bloque (Preparación, Fuerza · circuito...) están en
  `src/utils/blockTypes.js`; para añadir uno, se añade ahí (con su `tone`,
  `nameBase` y `numbering` para el nombre automático "Prep 1", "Bloque 2"...).
  El tipo no se muestra como etiqueta: el bloque es una tarjeta blanca con
  el nombre en gris oscuro y una barrita vertical del color del tipo
  (`.block-bar` + `blockToneVars`, color `tone.bar`); el PDF hace lo mismo.
  Las repeticiones de un bloque se llaman siempre "series" (excepción: el
  Mixto tipo Hyrox, "rondas"). Bloques de cardio (fase 8): Cardio continuo,
  Intervalos y Mixto (`layout` en `blockTypes.js`); su estructura va en
  `block.intervals` / `block.mixed` y los ejercicios de cardio llevan
  `kind: 'cardio'`, `doseUnit/doseValue`, `cardioIntensityType/Value` y
  `cadence` (todo en `src/utils/cardioZones.js`, colores de zonas incluidos).
  Cardio continuo e Intervalos solo admiten ejercicios de cardio (el
  constructor lo impide al añadir, arrastrar y cambiar el tipo del bloque). El
  cardio continuo guarda en `block.continuous` calentamiento, vuelta a la calma y
  el "Trabajo" (`workUnit/workValue/workIntensityType/workIntensityValue`); al
  guardar, el Trabajo se copia a cada ejercicio de cardio del bloque.
  En todos los bloques de cardio el orden es: ejercicios y, debajo, estructura +
  franja; el Mixto añade el desplegable `FormatHelp` (EMOM, AMRAP...) y el PDF
  lo escribe siempre.
  La franja por zonas es solo de Cardio continuo e Intervalos; en el Mixto
  cada estación lleva una barrita pequeña Cardio/Fuerza (`.station-bar`).
  El tipo de sesión (Fuerza rojo/Mixto azul/Cardio verde) lo elige el entrenador (`kindOverride`, se copia al `plannedSnapshot`) o se calcula con `sessionKind(blocks, override)` y se
  enseña solo como punto de color en la lista (`SessionKindTag`), filtro e icono en calendarios.
  "Bloque libre" ya no se ofrece: queda como tipo interno (`LEGACY_BLOCK_TYPES`)
  para abrir las sesiones antiguas. Cada bloque
  guarda `type` y `description`, que se copian al `plannedSnapshot` de la
  asignación (portal y PDF los leen de ahí).
- Ciclos (fase 9): colección `cycles` (`utils/cycles.js`, editor en `CycleBuilderView`)
  y Marcas 1RM en `client_marks` (`utils/marks.js`). El bloque "Ciclo" de una
  sesión (`type: 'cycle'`, `cycleId`) se convierte al asignar en ejercicios
  concretos de la aparición que toca a cada cliente (`cycleRef` en el bloque y
  `cycleIds` en la asignación); `storage.buildCycleSnapshotBlock`. El modal de
  asignar enseña la aparición de cada cliente y deja corregirla.
- Reglas de ciclo (fase 9b): cada ejercicio puede llevar varias (`row.rules`, con
  ámbito `scope` = todas o sesiones A, B…). Se aplican en orden sobre la semana 1
  y se recalculan solas (`recomputeRow` en `utils/cycles.js`); una casilla
  editada a mano pasa a `row.manual` y ya no las sigue. Las filas sin `rules`
  (ciclos antiguos) no se recalculan nunca.
- Programas (9b): `ProgramManager` es una lista como la de sesiones y ciclos
  (tarjetas/filas, panel de grupos, `tags` del programa con `TagSelector`);
  al pulsar un programa se abre `ProgramPreviewModal`. El editor
  (`ProgramBuilderView`) tiene un control "Normal / Fácil": en Fácil se elige
  una sesión por día de la semana y se repite en todas las semanas
  (`repetirSemanaUno`); al volver a Normal queda el programa generado, editable
  semana a semana. Las sesiones se arrastran con dnd-kit y la misma
  configuración que el creador de sesiones (`builder/dnd.jsx`). Ya no existe
  "Crear desde sesiones". Asignar (`ProgramAssignmentModal`, ventana ancha como
  la de asignar sesiones, varios clientes) crea las sesiones día a día
  (`programSessionPlan`; la semana 1 empieza el lunes de la semana de inicio) y
  cada repetición de una sesión con ciclo usa la siguiente aparición. Cancelar
  un programa (`ProgramCancelModal`, `storage.cancelProgramAssignments`) quita
  las sesiones aún no hechas o las deja; las hechas se conservan siempre. Se
  puede cancelar desde la tarjeta, la vista previa, la lista "Clientes con
  programa" y la ficha del cliente (`ClientPrograms`).
- Usa las variables CSS de `src/index.css` (`--accent`, `--gray-*`,
  `--radius-*`) en vez de colores sueltos.
- Iconos: `lucide-react` (de línea), no emojis.
- Seguimiento del deportista (fase 10):
  - Check-in (sus 5 escalas de bienestar se quitaron en la fase 14; `utils/wellness.js` solo las lee en los antiguos) y
    `utils/checkins.js` (plantilla, pantallas, validación). Colección `checkins`
    (id `${clientId}_${weekKey}`; el deportista lo crea una vez y no lo edita; el
    entrenador solo añade revisado/respuesta) y `checkin_templates/{orgId}`
    (se edita en Ajustes → Catálogos → Check-in). Hoy lee los check-ins con
    `storage.getCheckinsForClients` (una consulta por cliente: las reglas no
    dejan listar la colección entera al coach).
  - Carga (ya no se ve en la ficha desde la fase 14): `utils/trainingLoad.js`. Carga de sesión = RPE × minutos reales
    (`feedbackRpe` × `durationMinutes`, se guarda también `sessionLoad`).
    Semanas de lunes a domingo; ratio = última semana completa / media de las 4
    anteriores, banda 0,8–1,3, aviso en Hoy por encima de 1,5.
  - Gráficos: `ui/Chart.jsx` (SVG propio, sin librerías). 
  - Seguimiento de cargas por ejercicio (parte 4): `trackLoads` en el ejercicio de la
    biblioteca (casilla en su ventana, filtro "Con seguimiento" y selección múltiple
    con "Activar seguimiento de cargas" / "Quitar"; solo fuerza). En una sesión cada
    ejercicio puede forzarlo o quitarlo solo ahí (`trackLoads` true/false, botón
    "Cargas" del constructor; sin campo = sigue a la biblioteca). Un ciclo con
    "Seguimiento de cargas" lo activa en todos sus ejercicios. Todo se resuelve al
    asignar con `utils/loadTracking.js` (`resolveTrackLoads`) y se copia al
    `plannedSnapshot`; el portal solo lee el snapshot. En el portal, `SetCard` pide
    kg, reps y RIR (botones 0, 1, 2, 3, 4+; marcar la serie sin tocarlo confirma el
    RIR objetivo, que si se prescribió RPE es 10 − RPE). `rirLogged` por serie;
    los resultados antiguos sin RIR siguen contando.
  - Analítica de cargas (parte 5): pestaña "Cargas" de la ficha (`ClientLoads`,
    `?tab=seguimiento`, subvista "Cargas"; sustituye a "Analítica de Ejercicios"). Todas las cifras salen
    de `utils/loadAnalytics.js` (con tests en `test/loadAnalytics.test.js`):
    1RM estimado con Epley sobre repeticiones posibles (hechas + RIR, máx. 12; sin
    RIR, las hechas y "menos fiable"), % 1RM sobre la Marca o, si no hay, el mejor
    estimado de las 6 semanas previas, serie efectiva = RIR ≤ 3, zonas <70/70–80/80–90/>90.
    La propuesta de Marca solo se guarda si el entrenador pulsa el botón.
  - Cargas del equipo (parte 6): en Clientes, el selector "Fichas / Cargas" cambia a
    `TeamLoads` (un ejercicio, una fila por deportista de los que deja el filtro de
    grupo/entrenador; columnas ordenables; miniatura de 12 semanas). Cálculo: `teamRow`
    de `loadAnalytics.js`. Una consulta de resultados por cliente.
  - Tests periódicos (parte 7): `utils/periodicTests.js`. Una definición de test lleva
    `frequencyWeeks` (Ajustes → Catálogos → Tests → Definiciones, "Repetir cada") y,
    los de salto, `isJump: true` (botón "Añadir tests de salto": CMJ, SJ, Abalakov, DJ
    en la categoría "Saltos", en cm). Un resultado de salto admite `extras`
    (métricas escritas a mano: nombre, valor, unidad). Hoy: tarjeta "Tests pendientes"
    (nunca hechos o pasados de fecha). La gráfica de evolución, en Valoraciones →
    Historial, compara con la mejor marca.
