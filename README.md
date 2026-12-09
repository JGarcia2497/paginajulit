# Julit

Web para entrenadores y deportistas: fichas de clientes, librería de
ejercicios, entrenamientos, programas, agenda y portal del deportista.
React + Vite, con Firebase Authentication y Cloud Firestore.

## Funciona en el plan gratuito de Firebase (Spark), sin Cloud Functions

La app **no usa Cloud Functions**. Todo lo que hacían (crear y aceptar
invitaciones, asignar y reprogramar sesiones, guardar resultados) lo hace la
web escribiendo directamente en Firestore, en transacciones cuando varias
escrituras tienen que ir juntas, y **la seguridad está en
`firestore.rules`**:

| Antes (Cloud Function) | Ahora (web) | Lo comprueba la regla de |
|---|---|---|
| `createInvite` | `src/services/invitations.js` · `createInvite` | `client_invitations` |
| `consumeInvite` | `src/services/invitations.js` · `acceptInvite` | `client_invitations`, `users`, `clients` |
| `saveAssignmentFn` | `src/services/domainWrites.js` · `saveAssignmentTx` | `workout_assignments`, `audit_logs` |
| `rescheduleAssignmentFn` | `src/services/domainWrites.js` · `rescheduleAssignmentTx` | `workout_assignments`, `audit_logs` |
| `saveResultFn` | `src/services/domainWrites.js` · `saveResultTx` | `workout_results`, `workout_assignments`, `audit_logs` |

La carpeta `functions/` se conserva solo como referencia histórica: **nada en
`src/` la llama, no se publica y no hace falta el plan Blaze**. No la
despliegues (`firebase deploy --only functions`).

## Publicación

- **Web:** `.github/workflows/deploy.yml` la publica en GitHub Pages en cada
  push a `main`.
- **Reglas e índices de Firestore:** `.github/workflows/firebase-deploy.yml`
  los publica (`firebase deploy --only firestore:rules,firestore:indexes`)
  cuando un push a `main` toca `firestore.rules` o `firestore.indexes.json`, o
  a mano desde la pestaña *Actions*. Usa una cuenta de servicio guardada en el
  secreto `FIREBASE_SERVICE_ACCOUNT_JULIT_7DF90`.

## Desarrollo

```bash
npm ci
npm run dev
```

Contra emuladores locales (Auth y Firestore):

```bash
npx firebase emulators:start --only auth,firestore --project julit-mock-project
VITE_USE_FIREBASE_EMULATOR=true npm run dev
```

Tests de las reglas de Firestore (arrancan y paran el emulador solos):

```bash
npm run test:rules
```

Comprobar el código y compilar:

```bash
npm run lint
npm run build
```
