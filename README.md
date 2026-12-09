# Julit

Web de entrenamiento para un entrenador y sus deportistas.

- **Entrenador / owner:** fichas de clientes (datos, anamnesis, tests,
  notas privadas, historial), librería de ejercicios, constructor de
  entrenamientos y programas, agenda, asignación de sesiones y gestión de
  usuarios.
- **Deportista:** su portal con las sesiones asignadas, registro de cada
  entrenamiento (series, RPE, comentarios), sesiones libres, tests, récords y
  métricas.

Se publica en GitHub Pages, bajo la ruta `/paginajulit/` (la dirección exacta está en Settings → Pages del repositorio).

## Cómo entra cada persona

- El **owner** es el email de `src/config/roles.js` (y el mismo en
  `firestore.rules`); al iniciar sesión se crea su perfil y la organización.
- Los **deportistas** entran solo por invitación: en la ficha del cliente,
  "Generar enlace de invitación" crea un enlace de 7 días. Al abrirlo, el
  deportista crea su cuenta (o inicia sesión) y acepta; su cuenta queda
  vinculada a la ficha. `/register` sin enlace muestra "Registro solo por
  invitación".
- También se puede vincular una cuenta a mano desde **Usuarios**.

## Tecnología

- React 19 + Vite, React Router (HashRouter, por GitHub Pages).
- Firebase Authentication y Cloud Firestore, en el **plan gratuito Spark**.
- **Sin Cloud Functions:** todo se escribe desde la web, en transacciones
  cuando varias escrituras deben ir juntas, y la seguridad está en
  `firestore.rules`. La carpeta `functions/` es histórica y no se usa (ver
  `functions/README.md`).

## Publicación

| Qué | Cómo |
|---|---|
| Web | Automática: `.github/workflows/deploy.yml` la publica en GitHub Pages en cada push a `main`. |
| Reglas e índices de Firestore | `.github/workflows/firebase-deploy.yml`: se lanza solo cuando un push a `main` cambia `firestore.rules` o `firestore.indexes.json`, o a mano desde la pestaña *Actions*. Necesita el secreto `FIREBASE_SERVICE_ACCOUNT_JULIT_7DF90`. Sin él, se pueden publicar a mano pegando `firestore.rules` en Firebase Console → Firestore → Reglas. |
| Cloud Functions | No se publican. |

La configuración de Firebase de la web sale de los secretos `VITE_FIREBASE_*`
del repositorio (ver `.env.example`).

## Desarrollo en local

```bash
npm ci
npx firebase emulators:start --only auth,firestore --project julit-mock-project
```

En otra terminal:

```bash
VITE_USE_FIREBASE_EMULATOR=true npm run dev
```

La interfaz de los emuladores está en http://127.0.0.1:4000.

Comprobaciones:

```bash
npm run lint
npm run build
npm run test:rules
```

`npm run test:rules` arranca el emulador de Firestore, pasa los tests de
`test/` y lo para.

## Estructura

```
src/
  App.jsx, main.jsx      rutas por rol, carga diferida de pestañas, avisos
  pages/                 acceso: login, registro (solo con invitación),
                         recuperar contraseña, aceptar invitación
  components/            pantallas (ClientManager, ClientPortal,
                         WorkoutManager, ProgramManager, GlobalCalendar,
                         UserManager, ExerciseLibrary...) y modales
  services/
    storage.js           acceso a datos de toda la app
    domainWrites.js      asignar, reprogramar y guardar resultados (transacciones)
    invitations.js       crear y aceptar invitaciones
    firestoreService.js  envoltorio de Firestore
    authService.js, session.js
  contexts/AuthProvider  sesión y perfil (users/{uid}) en vivo
  config/                Firebase y email del owner
  utils/                 fechas, avisos (toast), PDF, grupos...
firestore.rules          seguridad de toda la app
test/                    tests de las reglas
docs/auditoria.md        auditoría de la web y plan de mejoras
scripts/                 utilidades sueltas (importación, owner inicial, limpieza)
```
