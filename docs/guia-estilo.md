# Guía de estilo de Julit

Normas de diseño de la web del entrenador, del portal del deportista y del
PDF. **Léela antes de tocar la interfaz y repásala antes de cada commit.**
Si algo de aquí choca con lo que pide una tarea, se hace lo que pide la
tarea y se actualiza esta guía en el mismo commit.

## 1. Densidad

Pantallas de trabajo: mucha información, poco aire. Nada grande "por si
acaso".

| Elemento | Medida |
|---|---|
| Texto base | 14 px (`0.875rem`) |
| Texto secundario (fechas, detalles, ayudas) | 13 px (`0.8125rem`) |
| Etiquetas mínimas (leyendas, contadores) | 11-12 px, nunca menos |
| Título de tarjeta | 15 px (`0.9375rem`), peso 600. **Nunca 700** |
| Barra superior | 48 px (`--nav-h`; úsala siempre, nunca el número a mano) |
| Cabecera de pantalla (`PageHeader`) | 40 px en una línea, título de 16 px, botones de 28 px (ficha del cliente: dos líneas, 56 px como mucho) |
| Filas de lista | 44-56 px de alto; en tarjetas compactas, 26 px (una línea) o 40 px (dos) |
| Controles (botones, campos, filtros) | 36-44 px de alto; 28 px en cabeceras y barras de controles de escritorio (36 en el móvil) |
| Relleno de tarjeta | 12-16 px (Hoy y Agenda: 6-10 px) |
| Hueco entre tarjetas | 12-16 px (Hoy y Agenda: 8 px) |

- **Para compactar se cambian tamaños reales**, nunca con `zoom` ni
  `transform: scale`.
- Fila de ejercicio del constructor (fase 18): casillas de 28 px de alto y
  40-46 de ancho, miniatura de 48 px, separación de 5 px y etiquetas de 9,5 px.
  El nombre, 12,5 px y hasta dos líneas, nunca baja de 200 px; lo
  que cede es el panel de ejercicios o una segunda línea, nunca el nombre.
- El resto de pantallas irá pasando a estas medidas (fase 13).
- Resto del constructor (fase 19): cabecera de bloque de 30 px con campos y
  botones de 24; fila "Bloques", 28 px con botón de 26. Panel de ejercicios:
  botones y desplegables de 28 px, buscador de 30, Todos/Fuerza/Cardio de 24;
  cada ejercicio, 48 px con el nombre a 13 px en negrita y su categoría a 10 px
  en `--gray-500`. Por debajo de 900 px de ancho, lo que se toca vuelve a 34-36 px.
  Esos 10 px y los 9,5 de arriba son las dos excepciones a los 11 px.
- Las cifras van con `font-variant-numeric: tabular-nums`.
- Un contador o indicador no pasa de 64 px de alto.

## 2. Color

- Solo variables de `src/index.css`: `--accent`, `--accent-soft`,
  `--accent-text`, `--gray-*`, `--green`, `--orange`, `--red`, `--red-soft`,
  `--radius-*`, `--shadow-*`... Nada de hexadecimales sueltos en el CSS
  nuevo.
- El color de un **tipo, categoría o estado** se enseña con:
  - la **barrita lateral** de 4×18 px (`CategoryMark`, `.block-bar`, chips
    de sesión), o
  - un **punto** de 8 px.
  
  **Nunca** con fondos ni contornos de color. Las tarjetas y chips son
  blancos con borde gris (`--gray-200`).
- Excepciones (pedidas expresamente):
  - Día **festivo**: fondo rojo muy suave (`--red-soft`) en todo el día, con
    su nombre al pasar el ratón.
  - Fin de semana en una línea de días: fondo gris muy suave (`--gray-50`).
  - Cabecera de pantalla (`PageHeader`): azul claro `--accent-soft`.
  - Portal del deportista: las series de intervalos y rondas del mixto ya
    hechas se rellenan de verde (`--green`) al marcarlas.
- **El vacío no se pinta casilla a casilla.** Si a un cliente le falta
  algo (nada programado), el aviso va una sola vez en su fila, pequeño y
  con la acción ("Sin sesiones · Asignar").
- Estados de una sesión: siempre de `src/utils/sessionStatus.js`.

  | Estado | Color | Cuándo |
  |---|---|---|
  | Completada | verde `--green` | El deportista la envió |
  | Programada | índigo `--accent` | Pendiente o en curso, de hoy en adelante |
  | Perdida | naranja `--orange` | Sin hacer y con la fecha pasada |
  | Cancelada | gris `--gray-400`, **tachada** | La canceló el entrenador. No cuenta como perdida ni en la adherencia |

  Festivo: `HOLIDAY_COLOR` (`--red-soft`) del mismo archivo.
- **Zonas de cardio** (Z1 azul claro, Z2 turquesa, Z3 amarillo, Z4 naranja,
  Z5 rojo): solo en la franja por zonas (`ui/ZoneStrip.jsx`), con los
  colores de `src/utils/cardioZones.js`. Son barras rellenas, sin contorno.
  La franja solo existe en **Cardio continuo e Intervalos**, y va **debajo de
  los ejercicios** del bloque (primero el ejercicio, después el gráfico con las
  series o el formato). El cardio continuo tiene el mismo panel que Intervalos, todo en una fila
  (Calentamiento, Trabajo con duración/distancia e intensidad, Parte principal,
  Vuelta a la calma y Total); sus ejercicios solo llevan Cadencia y Notas; el
  calentamiento y la vuelta a la calma salen en Z1 al principio y al final; el Mixto no la
  lleva (nada de barras o bloques grises).
- **Estaciones del Mixto**: cada una es una fila simple como un ejercicio de
  fuerza: número, barrita pequeña (`.station-bar`, 4×18 px) del color de su
  clase (Cardio turquesa, Fuerza índigo; `stationKind()`), nombre completo y
  dosis · intensidad en texto ("1000 m · Z3"). Mismo alto de fila y misma
  letra que el resto del constructor.
- **Tipo de sesión** (Fuerza rojo `#DC2626`, Mixto azul `#2563EB`, Cardio
  verde `#16A34A`; `SESSION_KINDS` de `blockTypes.js`). Lo elige el entrenador
  en el constructor ("Tipo de sesión": Auto / Fuerza / Mixto / Cardio, campo
  `kindOverride`); en Auto se calcula con `sessionKind()` sin contar
  Preparación: solo cardio → Cardio; cardio y mixto son la mitad o más →
  Mixto; si predomina la fuerza (aunque acabe con cardio o Hyrox) → Fuerza.
  En la lista de sesiones se enseña solo como un punto de color de 8 px
  (`SessionKindTag`, sin texto; el nombre sale en el `title`) junto al
  nombre, sin sumar altura. Además es opción del
  filtro "Tipo" y, en Hoy y Agenda, un icono gris pequeño (`SessionKindIcon`).
  En el resto de sitios (vista previa, portal, PDF) no se enseña.

## 3. Rejillas y listas

- **Tarjetas del mismo tamaño** en cada fila de una rejilla.
- **Listas alineadas como tablas**, con cabecera de columnas cuando hay más
  de dos datos por fila. Columnas de ancho fijo para que todo cuadre.
- Desplegar algo (una tarjeta, un grupo, un detalle) **no descoloca** lo
  demás: se despliega en su columna o encima (ventana, menú), nunca empujando
  las tarjetas de al lado.
- **Listas con casillas** (Sesiones, Ciclos, Programas): el nombre abre y
  cualquier otro punto de la fila o tarjeta la marca (`useRowSelection`). La
  celda de la casilla mide 40 px y marca entera.
- **Tarjetas de alto fijo** (Hoy): una tarjeta no crece con lo que lleva
  dentro ni mueve a las demás. Lo que no cabe, con scroll dentro
  (`ui/ScrollShadow`, cabecera fija y sombra abajo si queda más), y un icono
  de ampliar que abre una ventana con todos los elementos. Nada de "Ver todas
  (N)" ni de plegar.
- Tablas grandes (seguimiento de semanas): primera columna y cabecera fijas
  al hacer scroll; casillas del mismo ancho.

## 4. Textos

- Los **nombres** de ejercicio, sesión y cliente se ven **completos** (en dos
  líneas si hace falta). Lo que se recorta con "…" es la información
  secundaria (detalle, programa, fecha larga...). Excepción: chips de
  calendario muy estrechos, que llevan el nombre completo en el `title`.
- **Sin textos de ayuda fijos** que ocupen sitio. Si hace falta explicar
  algo, en el `title` o en un estado de vacío.
- **Sin grupos ni desplegables vacíos**: si no hay nada que enseñar, no se
  pinta el contenedor.
- **Estados de vacío de una sola línea** ("No hay sesiones esta semana.").
- Fecha de creación en una lista: completa, dd/mm/aaaa, aunque sea de este año.
- Fechas: "lun 14 dic", "hoy", "ayer", "hace 3 días". Sin horas en las
  sesiones (`scheduledAt` es `AAAA-MM-DD`).

## 5. Vocabulario

Igual en la web, el portal del deportista y el PDF:

| Se dice | Nunca |
|---|---|
| **series** (las repeticiones de un bloque, también las de unos intervalos) | vueltas, rondas |
| **rondas**, solo en el bloque Mixto tipo Hyrox ("Por rondas", "3 rondas") | vueltas |
| **Clientes** | jugadores, atletas (en menús y títulos) |
| **sesión** | rutina, workout, evento |
| **bloques por su nombre** ("Prep 1", "Bloque 2") | "Bloque de tipo..." |
| **Cancelada / Reactivar** (la sesión se queda, tachada) | Anulada |
| **Borrar sesión** (desaparece y no se puede deshacer) | Eliminar, quitar |
| **Reprogramar** | mover, cambiar fecha |
| **Festivo** | fiesta, vacaciones |

## 6. Reutilizar, no reinventar

| Necesidad | Componente |
|---|---|
| Cabecera de cada pantalla | `ui/PageHeader.jsx` (`ph__btn`, `ph__btn--ghost`, `ph--bar`) |
| Filtro de lista (categoría, cliente, grupo...) | `ui/FilterSelect.jsx`. **Nada de `<select>` nativos para filtros** |
| Filtro de 2-4 opciones fijas (Todos / Fuerza / Cardio) | `ui/SegmentedControl.jsx` (misma altura que `FilterSelect`; `size="sm"` en el constructor) |
| Desplegable con buscador en un formulario | `ui/FilterSelect.jsx` con `className="fsel--field"`, `clearable={false}` y, si hace falta, `renderOption` (iniciales, etiquetas en pequeño) |
| Elegir uno o varios días | `assign/DayPicker.jsx` (mini calendario con festivos, hoy y puntos) |
| Asignar sesiones | `WorkoutAssignmentModal.jsx`: se abre siempre la misma ventana, con lo que venga ya elegido |
| Categoría con sus subcategorías | `ui/CategoryMark.jsx` |
| Columnas de ancho ajustable | `builder/PanelResizer.jsx` (el tirador del constructor) |
| Bloque de una sesión | Tarjeta blanca con barrita (`.block-bar` + `blockToneVars`) |
| Franja por zonas (Cardio continuo e Intervalos) | `ui/ZoneStrip.jsx` + `blockZoneSegments()` (48 px de alto) |
| Explicación desplegable del formato del Mixto (en el PDF, escrita) | `ui/FormatHelp.jsx` + `mixedFormatHelp()` |
| Barrita de una estación del Mixto (Cardio/Fuerza) | `.station-bar` (`index.css`) + `stationKind()` |
| Tipo de sesión en la lista / icono en calendarios | `ui/SessionKind.jsx` (`SessionKindTag` / `SessionKindIcon`) |
| Estado de una sesión | `utils/sessionStatus.js` |
| Filtrar una lista por grupo en una fila | `ui/GroupChips.jsx` (chips con contador, menú de subgrupos y "Más") |
| Ejercicios de una sesión, en solo lectura | `ui/SessionBlocks.jsx` |
| Calendario de sesiones (Hoy y Agenda): Clientes / Calendario, 3 días / 7 días / Mes | `calendar/TeamCalendar.jsx` (un solo componente; vista y rango recordados por pantalla) |
| Abrir / reprogramar / cancelar / borrar una sesión | `calendar/useSessionActions.jsx` (menú `SessionMenu` y aviso con "Deshacer") |
| Scroll propio con sombra abajo | `ui/ScrollShadow.jsx` |
| Tarjeta de alto fijo con ventana ampliada (Hoy) | `today/TodayCards.jsx` (`TodayCard`, `TodayCardWindow`) con las filas de `today/TodayRows.jsx`, las mismas en las dos |
| Festivos (fondo del día, aviso al asignar) | `hooks/useHolidays.js` (`holidayOf(día)`) |
| Avisos | `toast.success()` / `toast.error()` / `toast.info()`; nunca `alert()` |
| Preferencias de vista que se recuerdan | `hooks/useStoredState.js` |
| Gráficas (barras, líneas, apiladas) | `ui/Chart.jsx`: SVG propio, colores con variables CSS, valor al pasar el ratón o tocar, se ajusta al ancho del móvil |
| Iconos | `lucide-react`, de línea. **Sin emojis** |

## 7. Accesibilidad

- Todo lo clicable es un `<button>` o un enlace; funciona con teclado.
- Los botones de solo icono llevan `aria-label`.
- Los menús se cierran con Escape y al pulsar fuera.
- Contraste AA: texto gris como mínimo `--gray-500` sobre blanco.

## 8. Ventanas

- Anchas (hasta 1160 px, pantalla completa en el móvil): `modal--wide`.
- Confirmar acciones destructivas: `window.confirm()`, salvo que haga falta
  pedir o comprobar algo más (el motivo al cancelar una sesión, si tiene datos
  al borrarla), que va en una ventana pequeña propia.
- Ampliada de una tarjeta: cabecera azul (`--accent-soft`) con título, número y
  buscador, hasta 1000 px de ancho y el 85 % del alto, dos columnas en
  escritorio. Lo que se resuelve sale de la lista y la ventana sigue abierta.

- El botón atrás del navegador cierra la ventana de encima y nada más. Con
  `overlayCloseProps()` ya ocurre; un menú flotante o un formulario a pantalla
  completa lleva `useBackClose()`.
- Cambiar de pantalla o de pestaña es un paso del historial; los filtros, la
  búsqueda y el mes no, pero se conservan al volver (`useViewState()`).

## 9. Comprobación antes de cada commit

1. `npm run build` sin errores (y `npm run lint`).
2. Probar en local con emuladores a **1280×550** (la zona útil real de la
   pantalla del entrenador: 1920×1080 con la escala de Windows ampliada),
   **1366×768**, **1536×730** y en **móvil (390 px)**, en claro y en oscuro.
   Texto de 11 px como mínimo y contraste 4,5:1.
3. Consola del navegador **sin errores**.
4. Lo ya guardado (sesiones, programas, asignaciones antiguas) **sigue
   abriéndose bien**.
5. Repasar esta guía en las pantallas tocadas.


## Ficha del cliente y Clientes (fase 9c)

- Tarjetas de cliente (fase 14): 268 px de ancho, 96 px de alto, todas iguales, nombre completo, chip blanco del grupo y próxima sesión, barrita de 3 px
  (verde con sesiones por delante, naranja sin ninguna). Filtro de grupos: `ui/GroupTreeSelect.jsx`, nunca una lista plana. Lista: filas de 44 px,
  cabecera fija y columnas ordenables. Ambas en `ClientListViews.jsx`.
- Gráficas reutilizables en `components/charts/` (`BarChart`, `LineChart`,
  `ActivityStrip`): la barra actual en `--accent`, las demás en
  `--accent-light` (#C7D2FE); el valor se lee al pasar el ratón, enfocar o tocar.

## Seguimiento de la ficha (fase 14)

- Las tarjetas de la ficha van sobre el fondo de la página, sin un recuadro que
  las envuelva: 8 px entre bloques, 20 px a los lados, relleno de 7-8 px arriba
  y abajo y 12 px a los lados.
- **A 1280×550, sin scroll: las cuatro tarjetas de arriba (102 px, una fila) y 7
  filas de Seguimiento.** Se mide en el navegador, no a ojo.
- Lo que no cabe en una tarjeta de 102 px se corta con "Ver más" (ventana). Sin
  datos, una línea gris; nunca un gráfico vacío.
- Barras por sesión (`charts/SessionBars.jsx`): el número arriba y el día abajo.
  Bienestar: verde 4-5, ámbar 3, rojo 1-2. Dureza: índigo, naranja en 9 y 10.
- Fila de Seguimiento: 32 px (46 en móvil): nombre, valor en negrita, cambio
  (verde mejora, rojo empeora, gris si es el peso), detalle gris, mini línea de
  90×24 y flecha. Con un solo dato, un punto. Se despliega en el sitio, una a la vez.
- Origen de un punto (`OriginMark`), por forma además de color: círculo =
  añadida por ti, cuadrado naranja = día de test, rombo verde = récord aceptado.
- Etiqueta "Test": `ui/TestTag.jsx` (naranja suave). En el constructor es el
  propio botón encendido, del mismo color.

## Historial y Valoración de la ficha (9e · partes 5 y 6)

- Historial y programas (fase 16): el mes entero a la izquierda y tres tarjetas
  de 372 px a la derecha, sin scroll a 1280×550. Cada sesión es una línea de
  17 px con punto, fondo suave del color de su estado (aquí sí se permite el
  fondo) y su nombre; las canceladas, tachadas. En este calendario los estados
  se llaman Hecha, Programada, No hecha y Cancelada. Los días del programa
  llevan `--accent-soft`; hoy, borde `--accent`.
- Ventana de un programa: una fila de semanas y una columna por día, con scroll
  dentro de cada columna. Los ejercicios, siempre con `ui/SessionBlocks`.
- Valoración (fase 15): resumen de 4 tarjetas que cabe en la pantalla. Arriba,
  datos personales y de deporte (4 columnas: etiqueta gris de 11,5 px y dato
  debajo, solo los que existan); debajo, tres tarjetas iguales hasta el final de
  la pantalla. Texto 13/19 px, título 13,5 px, relleno 10/14 px. Se corta por
  líneas enteras y "Ver más" abre la ventana. Sin datos: solo título y lápiz.
- Las acciones de una pestaña (fecha, PDF, crear) van en la línea de las
  pestañas, a la derecha; no se añade otra cabecera dentro.
- Formularios a pantalla completa: una sola barra de 44 px arriba con todas las
  acciones, sin pie; las casillas de texto se reparten el alto y tienen scroll
  dentro. Sin ejemplos dentro de las casillas; el valor anterior, en gris junto
  al nombre ("antes 33"). En móvil, una columna y scroll de página.

## Tema claro y oscuro

- La vista del entrenador tiene tema claro (por defecto), oscuro y automático
  (`utils/theme.js`, `hooks/useTheme.js`; el interruptor está en la barra
  superior y en Ajustes › Mi perfil). El portal del deportista y los PDF son
  siempre claros.
- **No se añaden colores sueltos nuevos.** Ni `#fff`, ni `white`, ni hex, ni
  `rgb()` en CSS o estilos en línea: se usan las variables de `src/index.css`
  (`--white` es el color de las tarjetas, `--gray-*` es una escala que se
  invierte en oscuro, `--accent-ink` es el acento como color de texto,
  `--on-accent` el texto sobre fondos de color, `--red-text`, `--red-line`,
  `--green-line`, `--accent-line`...). Si falta una, se define en las dos
  versiones (`:root` y `[data-theme="dark"]`).
- Excepciones válidas: el color de cada categoría/estado (`categoryColors`,
  `sessionStatus`), fondos negros de vídeo/imagen y sombras con `rgba`.
- Contraste mínimo 4,5:1 en ambos temas.

## Calendario (Hoy y Agenda)

- **Mes: el mes entero, sin scroll** a 1280×550, también con 6 semanas. Las
  semanas se reparten el alto que queda de ventana (hasta 130 px cada una).
  Casilla: número de 11 px y sesiones de una línea de 14 px (barrita de 3 px y
  cliente), tantas como quepan enteras; si hay más, la última línea es "+N más".
- 3 y 7 días: 320 px en Hoy y todo el alto en Agenda, con un solo scroll y la
  cabecera de día (28 px) fija. Tarjeta de sesión de dos líneas (≈ 37 px):
  cliente, con el RPE a la derecha, y sesión. El estado, en la barrita y en el
  `title`.
- Vista Clientes: mismo alto; filas de 38 px, sesiones en una línea de 22 px,
  columna del cliente de 172 px. Primera columna y cabecera fijas.
- Móvil: lista por días, con tarjetas de tres líneas.

## Equipos (fase 16-17)

- Una asignación de equipo es **una sola entrada** en la vista Calendario y en
  "Hoy entrenan": icono `Users`, nombre del grupo o subgrupo, sesión y
  "hechas/total", con la barrita lateral del estado y fondo `--accent-soft`
  (única tarjeta de calendario con fondo de color). En la vista Clientes, cada
  persona ve la suya con un icono `Users` de 11 px.
- La ventana del equipo (`.tsw`, 340 px) se abre junto a la entrada: una fila
  de 28 px por persona (40 en el móvil) con su estado: Programada, Hecha, No
  hecha, Cambiada y Quitada. Las acciones de una persona se abren debajo de su
  fila; Mover, Editar sesión y Borrar, abajo, son las de todo el equipo.
- Textos fijos: "Cambiar por otra sesión", "Editar sus ejercicios",
  "Quitársela" y "Volver a la del equipo".

## Hoy: mosaico de tarjetas

- Tres columnas (1,25 · 1 · 1) y dos filas: Por revisar ocupa las dos filas de la
  primera; arriba Hoy entrenan y Molestias, abajo Perdidas y Adherencia. Menos de
  1000 px: dos columnas, con Por revisar a todo el ancho; móvil: una.
- Alto fijo: 170 px las pequeñas y 348 px Por revisar. Cabecera de 28 px: título
  (abre la ventana), número, periodo en gris y ampliar (`Maximize2`).
- Fila de 26 px: barrita, cliente, detalle en gris recortado y dato a la derecha.
  En Por revisar, dos líneas (40 px); el cuadro de responder se abre dentro.

## Mensajes y estado del cliente (fase 11)

- Contactar al deportista: `ui/MessageButtons` (WhatsApp y Email, iconos de lucide). En sitios estrechos, `compact` (solo iconos con `aria-label`). Nunca se envía nada solo: se abre WhatsApp o el correo con el texto preparado.
- Si falta el teléfono o el correo, el botón se ve punteado y apagado, y una línea corta lleva a completarlo.
- Estado del cliente: `ui/ClientStateChip`, chip gris que solo aparece si no es Activo.
