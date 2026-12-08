# Auditoría completa de Julit

**Fecha:** 8 de diciembre de 2026
**Tipo:** revisión del código entero (no de un cambio concreto)
**Alcance:** `src/`, `firestore.rules`, `functions/`, configuración y despliegue
**Lo que NO se ha hecho:** revisión visual. La web no se ha abierto ni se han hecho capturas, así que todo lo de diseño sale de leer el código y el CSS. Conviene confirmarlo a ojo en la web.

**Lentes aplicadas:** diseño, UX, frontend (React), arquitectura, orden del repositorio, preparación para producción (incluye seguridad), rendimiento y accesibilidad (las de `audit-suite`), más `web-design-guidelines`, `vercel-react-best-practices` y `dashboard-review`.
**Lentes descartadas:**
- `audit-as-backend-eng` y `audit-as-dx-eng`: están pensadas para Rust/Tauri y para herramientas de programadores; no aplican a esta web.
- `design-critique`: necesita ver la web renderizada.

---

## Veredicto general: APROBAR CON CAMBIOS

La web está bien construida para ser un prototipo: hay rutas reales, modales con cierre por Escape, botones ▲▼ como alternativa al arrastrar, tests de reglas y comentarios que explican cada decisión. Hay un problema serio que conviene arreglar **antes de meter clientes reales**: las reglas de Firestore dejan que cualquier usuario con sesión iniciada lea la anamnesis (lesiones, medicación, cirugías), los resultados de tests y las notas privadas de todos los deportistas. El resto son mejoras de experiencia, de rendimiento y de orden.

## Veredicto por lente

| Lente | Veredicto | Críticos | Recomendaciones |
|---|---|---|---|
| Diseño | Aprobar con cambios | 0 | 5 |
| UX | Aprobar con cambios | 1 | 5 |
| Frontend (React) | Aprobar con cambios | 0 | 5 |
| Arquitectura | Aprobar con cambios | 0 | 4 |
| Orden del repositorio | Aprobar con cambios | 0 | 6 |
| Producción y seguridad | **Rehacer reglas** | 2 | 5 |
| Rendimiento | Aprobar con cambios | 0 | 4 |
| Accesibilidad | Aprobar con cambios | 0 | 5 |

---

## Los 10 arreglos con más valor y menos esfuerzo

| # | Arreglo | Esfuerzo | Por qué primero |
|---|---|---|---|
| 1 | Cerrar en `firestore.rules` las colecciones `anamnesis`, `test_results`, `private_notes` y `change_history`, y hacer que las consultas filtren por `clientId` en Firestore | Medio | Datos de salud de tus clientes expuestos. Ver C1. |
| 2 | Avisar antes de salir del constructor de entrenamientos o programas con cambios sin guardar | Bajo | Hoy pierdes una sesión entera con un clic. Ver C3. |
| 3 | Revisar el email del owner en `firestore.rules` (no coincide con `roles.js`) y decidir si `/register` debe seguir abierto o solo se entra por invitación | Bajo | Controla quién puede crear cuenta y quién es administrador. Ver C2. |
| 4 | Añadir un `ErrorBoundary` con mensaje y botón "Recargar" | Bajo | Hoy cualquier error de React deja la pantalla en blanco. |
| 5 | Cargar las consultas del portal del deportista en paralelo (`Promise.all`) y separar el código del entrenador y del deportista (`React.lazy`) | Bajo | El deportista, en el móvil, espera 7 consultas en cadena y descarga toda la parte del entrenador. |
| 6 | Sustituir los `alert()` por avisos dentro de la web y confirmar cada guardado ("Entrenamiento guardado") | Medio | Hoy no hay confirmación visible de que algo se ha guardado. |
| 7 | Hacer accesibles por teclado las tarjetas de cliente y las filas de entrenamientos y programas | Bajo | Hoy solo funcionan con ratón. |
| 8 | Pasar las fotos de base64 en Firestore a Firebase Storage | Medio-alto | La librería se volverá lenta al crecer; cada ficha tiene un límite de 1 MB. |
| 9 | Limpieza: código muerto, "FitCoachPro" → Julit, README de la plantilla, añadir un `CLAUDE.md` | Bajo | Proyecto más claro y sesiones de Claude Code más baratas (sabe qué es cada cosa sin releerlo todo). |
| 10 | Reglas por entrenador (`coachId`) y por organización en asignaciones, resultados y tests | Medio | Imprescindible el día que entre un segundo entrenador. Ver I1. |

---

## Críticos (arreglar antes de tener clientes reales)

### C1. Datos de salud y notas privadas visibles para cualquier usuario con sesión
- **Dónde:** `firestore.rules:217-222` (regla genérica `match /{collection}/{docId}`), `src/services/storage.js:440` (`getAnamnesisByClientId`), `:469` (`getTestResults`), `:773` (`getPrivateNotes`), `src/components/ClientPortal.jsx:702` y `:716`.
- **Problema:** la regla genérica permite leer `anamnesis`, `test_results`, `private_notes` y `change_history` a cualquiera que tenga `request.auth != null`, sin mirar el rol ni el cliente. Además, `/register` está abierto: cualquiera puede crear una cuenta y, con la configuración de Firebase que va en la web publicada, leer esas colecciones enteras. Y aunque nadie lo intente a propósito, el portal del deportista ya descarga la anamnesis y los tests de **todos** los deportistas de la organización y después se queda solo con los suyos en el navegador. Cualquier deportista los puede ver en las herramientas de desarrollador.
- **Por qué importa:** son datos de salud (lesiones, medicación, cirugías) y tus notas privadas. Es lo más delicado que guardas, y la protección de datos es especialmente estricta con este tipo de información.
- **Arreglo:**
  1. Sacar esas cuatro colecciones de la regla genérica y darles reglas propias:
     - lectura del entrenador del cliente (u owner);
     - lectura del deportista solo si `resource.data.clientId == getUserData().clientId`;
     - `private_notes` solo para el entrenador u owner, nunca para el deportista.
  2. Cambiar las consultas para que filtren `clientId` en Firestore (`where('clientId','==',...)`), como ya hace `getExerciseAnalytics`.
  3. Añadir los casos a `test/firestore.rules.test.js`.
  4. Desplegar las reglas (`firebase deploy --only firestore:rules`): el workflow de GitHub solo publica la web, no las reglas.

### C2. El owner de las reglas no es el mismo que el de la web
- **Dónde:** `firestore.rules:21-24` (`isBootstrapOwner`) frente a `src/config/roles.js:6` (`OWNER_EMAILS`).
- **Problema:** las reglas dan control de owner a un email y la web reconoce como owner a otro distinto.
- **Por qué importa:** si el email de las reglas no es tuyo, esa persona puede crearse un perfil de owner. Si es tuyo pero el antiguo, es una incoherencia que tarde o temprano dará un fallo raro de permisos.
- **Arreglo:** dejar un único email, el correcto, en los dos sitios (o en ninguno, si el owner ya existe y no hace falta el arranque inicial). De paso, decide si `/register` debe seguir abierto. Si los deportistas entran siempre por invitación (`/invite`), cerrarlo reduce mucho el riesgo.

### C3. Salir del constructor borra el trabajo sin preguntar
- **Dónde:** `src/components/WorkoutBuilderView.jsx:526` (botón "✕ Salir del constructor"), `src/components/WorkoutManager.jsx:244-254`. Lo mismo pasa en `ProgramBuilderView.jsx:297`.
- **Problema:** el constructor es un estado dentro de la pestaña, no una ruta. Al pulsar "Salir", cambiar de pestaña en la barra superior o darle a "atrás" en el navegador, se descarta todo sin avisar. El formulario de ejercicios ya tiene este aviso (`ExerciseFormModal.jsx:49-53`); el constructor, que es donde más trabajo se acumula, no.
- **Por qué importa:** es la herramienta que más usas. Perder 20 minutos de programación por un clic es lo que más frustra.
- **Arreglo:** comparar el formulario con su estado inicial (igual que en `ExerciseFormModal`) y pedir confirmación al salir, más un `beforeunload` para el cierre de pestaña. Mejor todavía: guardar un borrador automático en `localStorage` y ofrecer recuperarlo.

---

## Importantes

| # | Problema | Dónde | Por qué importa | Arreglo |
|---|---|---|---|---|
| I1 | Las reglas no comprueban organización ni entrenador en `workout_assignments`, `workout_results`, `assessments`, `programs` y `workouts`: cualquier `coach` lee y escribe los de todos | `firestore.rules:143-209` | Con un solo entrenador no se nota; con un segundo, vería y podría borrar a los clientes de los demás. `clients` sí lo comprueba, el resto no. | Añadir `belongsToOrganization(resource.data.orgId)` y, donde toque, comprobar el `coachId` del cliente |
| I2 | El deportista puede reescribir cualquier campo de su resultado, incluido tu feedback | `firestore.rules:190-195` | Podría borrar o cambiar tus comentarios | Limitar los campos que puede tocar (`request.resource.data.diff(resource.data).affectedKeys().hasOnly([...])`) |
| I3 | Las fotos se guardan como base64 dentro de los documentos | `ExerciseFormModal.jsx:142`, `ClientManager.jsx:872` | Cada vez que se carga la librería se descargan todas las fotos. Firestore limita cada documento a 1 MB. Se carga 6 veces en distintas pantallas. | Subir las fotos a Firebase Storage y guardar solo la URL |
| I4 | No hay `ErrorBoundary` | `src/App.jsx` | Un error en cualquier componente deja la pantalla en blanco, sin explicación | Componente que capture el error y muestre "Algo ha fallado · Recargar" |
| I5 | Portal del deportista: 7 consultas en cadena | `ClientPortal.jsx:685-716` | En el móvil, con datos móviles, tarda bastante más de lo necesario | `Promise.all` con las consultas independientes |
| I6 | Todo el código se descarga de golpe (no hay `React.lazy`) | `src/App.jsx:1-18` | El deportista descarga el constructor, la agenda, la gestión de usuarios… que nunca usará | `React.lazy` + `Suspense` por rol y por pestaña |
| I7 | Tu feedback está escondido | `ClientManager.jsx` (pestaña Entrenamientos de cada ficha) | Para ver qué ha hecho cada deportista hay que abrir las fichas una a una. `getComplianceMetrics` (`storage.js:830`) existe pero no se usa. | Pantalla "Hoy" (ver propuesta anterior) |
| I8 | Mensajes con `alert()` (18) y `confirm()` (14), y ninguna confirmación de "guardado" | Varios; p. ej. `ClientManager.jsx:160`, `ExerciseLibrary.jsx:229` | Los `alert()` bloquean y quedan bruscos; sin confirmación no sabes si se guardó | Pequeño sistema de avisos (toast) con `aria-live="polite"` |
| I9 | La configuración de Firebase usa valores falsos si faltan las variables de entorno | `src/config/firebase.js:8-15` | Si falta un secreto en GitHub, la web se publica y falla de forma confusa | En producción, fallar en el build si falta alguna `VITE_FIREBASE_*` |
| I10 | Las reglas y las Cloud Functions no se despliegan con el workflow | `.github/workflows/deploy.yml` | Lo que hay en el repositorio puede no ser lo que está activo | Desplegarlas a mano tras cada cambio o añadir un paso al workflow |

---

## Menores

| # | Problema | Dónde | Arreglo |
|---|---|---|---|
| M1 | 380 `style={{...}}` en JSX y 75 colores hex escritos a mano en JSX | Sobre todo `ClientPortal.jsx` (112), `ClientManager.jsx` (69), `ProgramManager.jsx` (37) | Pasarlos a clases CSS que usen las variables de `index.css` |
| M2 | Radios de borde mezclados: tokens (`--radius-*`) y valores sueltos (4, 6, 7, 8, 12, 16 px) | CSS de componentes | Usar siempre los tres tokens |
| M3 | No hay `prefers-reduced-motion` y hay 25 `transition: all` | `index.css`, `ClientPortal.css`… | Media query global que reduzca animaciones; listar las propiedades en cada transición |
| M4 | Solo 2 archivos tienen estilos `:focus-visible` | `Navbar.css`, `CalendarGrid.css` | Anillo de foco común para botones en `index.css` |
| M5 | Solo 3 de los ~14 modales encierran el foco dentro (`focusTrap`) | `AssignmentDetailModal`, `WorkoutAssignmentModal`, `RescheduleModal` | Aplicar `focusTrap.js` a todos, o usar `<dialog>` nativo |
| M6 | Tarjetas de cliente (`<article onClick>`) y filas de tabla (`<tr onClick>`) no funcionan con teclado | `ClientManager.jsx:1115`, `WorkoutManager.jsx:415`, `ProgramManager.jsx:261` | Un `<button>` dentro de la tarjeta o la fila, o `tabIndex` + Enter |
| M7 | Ningún `aria-live`: los cambios de estado no se anuncian | Toda la app | Se resuelve junto con I8 |
| M8 | Números sin `tabular-nums` en tablas y analíticas | `ClientManager.jsx` (analítica), tablas | `font-variant-numeric: tabular-nums` |
| M9 | `stripAccents` copiado 8 veces; compresión de imagen copiada 2 veces | 7 componentes + `storage.js`; `ExerciseFormModal`, `ClientManager` | Moverlos a `src/utils/` |
| M10 | `storage.js` tiene 1.525 líneas; `ClientPortal.jsx`, 1.525; `ClientManager.jsx`, 1.408 | — | Partir por dominio (clientes, entrenamientos, resultados, tests) a medida que se toquen |
| M11 | Los permisos del cliente se aplican "parcheando" métodos de `storage` al final del archivo | `storage.js:1492-1508` | Está bien como defensa extra, pero la seguridad real son las reglas (C1) |
| M12 | `ClientManager` y `UserManager` llaman a `firestoreService` directamente, saltándose `storage` | — | Pasar esas llamadas por `storage` |
| M13 | 49 `console.log/warn/error` | Toda la app | Dejar solo los errores |
| M14 | `framer-motion` se usa solo en la animación del login | `layout/AuthLayout.jsx` | Sustituirlo por CSS y quitar la dependencia |
| M15 | `ui/Button` y `ui/Input` solo se usan en las páginas de acceso; el resto usa clases `el__btn` | `src/components/ui/` | Elegir uno de los dos sistemas |
| M16 | Hay tests de reglas y de funciones, pero no hay script para lanzarlos ni se ejecutan en CI | `package.json`, `test/`, `functions/test/` | Añadir `"test"` y ejecutarlo antes de desplegar |

### Código y archivos que sobran
- Componentes que no se usan: `TabPlaceholder.jsx/.css` y `ProtectedRoute.jsx` (`RoleRoute.jsx` ya exporta el suyo).
- Funciones de `storage.js` sin uso: `migrateLegacyData`, `getAllClientsInOrg`, `deleteAssessment`, `rescheduleAssignment` y `saveChangeLog`. Esta última, además, escribe en `audit_logs`, que las reglas deniegan.
- `getComplianceMetrics` está sin uso, pero **no la borres**: sirve para la pantalla "Hoy".
- Restos de la plantilla: `src/assets/react.svg`, `vite.svg`, `hero.png`, las fotos de ejemplo de `public/exercises/` y el `README.md` (es el de Vite).
- Claves antiguas `CATEGORIES` y `SUBCATEGORIES` en `storage.js`, marcadas como legacy.
- Pestaña "Pagos" vacía en la ficha del cliente.
- "FitCoachPro" en `Navbar.jsx`, `index.html` (título y descripción).

---

## Detalle por lente

### 1. Diseño
**Veredicto:** aprobar con cambios.
- **Tokens:** hay un sistema básico en `index.css` (grises, acento índigo, verde, rojo, ámbar; radios sm/md/lg; sombras), pero se salta a menudo: 34 hex en `index.css` fuera de `:root`, entre 4 y 19 por archivo CSS de componente y 75 en JSX. Algunos tonos del acento se repiten a mano (`rgba(79,70,229,…)` y `rgba(99,102,241,…)`, que son dos índigos distintos).
- **Estados:** los inputs tienen foco visible (`.el__input:focus` con sombra); los botones dependen del anillo por defecto del navegador. Las pantallas tienen estados vacíos y de carga ("Cargando…", "No se encontraron…"), aunque son solo texto.
- **Modo oscuro:** no existe. No es imprescindible; si algún día se añade, los colores escritos a mano lo complicarán.
- **Animación:** entradas de modal con buena curva (`cubic-bezier(0.16,1,0.3,1)`, 0,3 s) y sin `prefers-reduced-motion`.
- **Iconos:** mezcla de emojis (barra superior, pestañas), SVG a mano y `lucide-react` (solo en las páginas de acceso). Mejor elegir uno.

| Elemento | Hover | Foco | Deshabilitado | Cargando | Vacío | Error |
|---|---|---|---|---|---|---|
| Barra superior | ✓ | ✓ | — | — | — | — |
| Tarjetas de cliente | ✓ | ✗ | — | ✓ texto | ✓ | ✗ |
| Constructor | ✓ | parcial | ✓ (▲▼) | ✗ al guardar | ✓ | `errorMsg` |
| Modales | ✓ | parcial | ✓ | ✓ | — | ✓ |
| Portal del deportista | ✓ | parcial | ✓ | ✓ | ✓ ("¡Todo al día!") | ✓ |

### 2. UX
**Veredicto:** aprobar con cambios (1 crítico: C3).

Recorrido del entrenador:
1. Entra → cae en Clientes. **AVISO:** no ve qué ha pasado desde la última vez.
2. Crea un entrenamiento → constructor. Correcto, con arrastrar, ▲▼ y duplicar.
3. Guarda → vuelve a la lista. **AVISO:** no hay confirmación y tiene que buscar el entrenamiento para asignarlo (dos pasos donde podría haber uno: "Guardar y asignar").
4. Asigna → modal con fechas y destinatario. Correcto.
5. El deportista lo completa → **FALLO:** al entrenador no le llega nada; tiene que entrar en cada ficha.
6. Responde con feedback → dentro de la ficha. Correcto, pero escondido.

Otros puntos:
- Eliminar cliente pide escribir el nombre (bien); eliminar ejercicios y entrenamientos usa `confirm()` genérico. No hay deshacer en ningún sitio.
- Los mensajes de error son claros y en español ("Debes añadir al menos un bloque a la sesión.").
- La ficha de cliente tiene 8 pestañas (una vacía). Agrupar Entrenamientos + Calendario + Programas reduciría la carga.

### 3. Frontend (React)
**Veredicto:** aprobar con cambios.
- JavaScript sin TypeScript: no hay tipos. Para una web de este tamaño se puede vivir con ello, pero los cambios de forma de los datos (como las migraciones de `normalizarBloque`) no los detecta nadie.
- Cargas en cascada: `ClientDetail` hace 4 `await` seguidos (`ClientManager.jsx:73-88`) y el portal, 7. Solo 6 archivos usan `Promise.all`.
- No hay `ErrorBoundary` ni `React.lazy`. El PDF sí se carga bajo demanda (`import('../utils/workoutPdf')`), que está bien.
- 4 listas usan el índice como `key`. Revisar las que se reordenan.
- Las búsquedas filtran en cada pulsación sin esperar; con el volumen actual no es un problema.

### 4. Arquitectura
**Veredicto:** aprobar con cambios.

```
páginas/componentes ──► storage.js (1.525 líneas, todo el dominio)
        │                    ├──► firestoreService ──► Firestore
        │                    └──► functionsService ──► Cloud Functions (asignar, reprogramar, guardar resultado)
        └──► firestoreService (directo: ClientManager, UserManager)   ← se salta la capa
```
- `storage.js` mezcla clientes, entrenamientos, programas, resultados, tests, analítica y calendario.
- Utilidades duplicadas (M9).
- Buena decisión: las escrituras críticas (asignaciones, resultados) pasan por Cloud Functions.

### 5. Orden del repositorio
**Veredicto:** aprobar con cambios.

| Convención | Estado |
|---|---|
| Ubicación de archivos | ✓ (components, services, utils, pages) |
| Nombres | Mezcla español/inglés (`anadirEjercicio`, `handleSaveWorkout`), aceptable |
| Código muerto | ✗ (ver lista) |
| Logs | ✗ 49 `console.*` |
| Linter | Dos configuraciones (`eslint.config.js` y `.oxlintrc.json`); el script usa oxlint |
| Tests | Existen pero no se lanzan |
| `CLAUDE.md` | ✗ No existe. Recomendado: qué es la app, estructura, cómo se despliega (web por GitHub Actions; reglas y funciones a mano) y que los cambios van directos a `main` |

### 6. Producción y seguridad
**Veredicto:** rehacer las reglas (C1, C2); el resto, aprobar con cambios.

| Escenario | Qué falla | Impacto | ¿Lo cubre hoy? |
|---|---|---|---|
| Alguien se registra en `/register` | Puede leer anamnesis, tests y notas privadas | Fuga de datos de salud | ✗ |
| Un deportista abre su portal | Descarga la anamnesis y los tests de todos | Fuga dentro de la organización | ✗ |
| Error de render en un componente | Pantalla en blanco | Bloqueo total | ✗ |
| Se cae una Cloud Function | La asignación o el resultado no se guarda | Se muestra error; el deportista podría perder el registro de la sesión | Parcial |
| Falta un secreto en GitHub Actions | La web arranca con configuración falsa | Errores confusos | ✗ |
| Cambias `firestore.rules` | No se despliega solo | Reglas desfasadas | ✗ |

### 7. Rendimiento
**Veredicto:** aprobar con cambios.

| Recurso | Ahora | Riesgo al crecer |
|---|---|---|
| Fotos | base64 dentro de cada documento | Alto (I3) |
| Consultas al abrir el portal | 7 en serie | Medio (I5) |
| Colecciones completas | `getCollection` trae toda la organización y filtra en memoria (notas, tests, anamnesis) | Medio; además es el origen de C1 |
| Código inicial | Toda la app en un solo paquete | Medio (I6) |
| Listas | Sin virtualizar | Bajo hasta unos cientos de elementos |

### 8. Accesibilidad
**Veredicto:** aprobar con cambios.
- Bien: `lang="es"`, pestañas con `role="tab"` y `aria-selected`, menú móvil con `aria-expanded`, Escape cierra menús y modales, botones ▲▼ como alternativa al arrastre, `aria-label` en los botones de iconos principales.
- A mejorar: M4, M5, M6 y M7; solo 6 componentes asocian `label` e input con `htmlFor`; no hay enlace para saltar al contenido.

### 9. Web Interface Guidelines (resumen)
- `transition: all` ×25 · sin `prefers-reduced-motion` · 8 `<img>` sin tamaño explícito · sin `tabular-nums` · 24 elementos no interactivos con `onClick` · sin avisos antes de perder cambios en el constructor · acciones destructivas sin deshacer · 45 textos con "..." en vez de "…".

### 10. Revisión de paneles (Clientes, Agenda, Entrenamientos)
*Revisado leyendo el código, sin ver la web renderizada.*
- **Imprescindible:** no hay una pantalla que diga qué hacer hoy (I7).
- **Conveniente:** las tarjetas de cliente no muestran ningún dato de actividad (última sesión, adherencia). La Agenda filtra por entrenador, cliente y estado, pero no hay botón de "limpiar filtros" visible.
- **Detalle:** la leyenda de estados (Completado, En progreso, Pendiente, Perdido) se apoya solo en el color; añadir un icono o texto.
