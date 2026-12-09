# functions/ — NO SE USA

Estas Cloud Functions (createInvite, consumeInvite, saveAssignmentFn,
rescheduleAssignmentFn, saveResultFn) ya no las llama la app: lo que hacían lo
hace ahora la web directamente en Firestore, protegido por `firestore.rules`
(ver el README principal). Se conservan solo como referencia.

No las publiques: necesitarían el plan de pago Blaze. Por eso `firebase.json`
no tiene sección `functions` y ningún workflow las despliega.
