import { useCallback, useMemo } from 'react';
import { doc, setDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from '../contexts/AuthProvider';
import { toast } from '../utils/toast';

// Ejercicios favoritos de cada entrenador. Se guardan en su propio perfil
// (users/{uid}.favoriteExerciseIds), que las reglas ya le dejan editar sin
// tocar su rol ni su organización; así cada entrenador tiene los suyos y se
// actualizan al momento en todas las pantallas (el perfil se escucha en vivo
// desde AuthProvider).
//
// Antes la estrella se guardaba en el propio ejercicio (campo "favorite"),
// compartida por todos. Mientras un entrenador no haya tocado sus favoritos,
// se parte de esas estrellas antiguas para que no desaparezcan de golpe.
export function useExerciseFavorites(exercises = []) {
  const { currentUser, userProfile } = useAuth() || {};
  const stored = userProfile?.favoriteExerciseIds;
  const hasOwnList = Array.isArray(stored);

  const favoriteIds = useMemo(() => {
    if (hasOwnList) return new Set(stored.map(String));
    return new Set(exercises.filter(ex => ex.favorite).map(ex => String(ex.id)));
  }, [hasOwnList, stored, exercises]);

  const isFavorite = useCallback(id => favoriteIds.has(String(id)), [favoriteIds]);

  const toggleFavorite = useCallback(async (exerciseId) => {
    if (!currentUser) return;
    const id = String(exerciseId);
    const ref = doc(db, 'users', currentUser.uid);
    const willBeFavorite = !favoriteIds.has(id);
    try {
      if (hasOwnList) {
        await setDoc(ref, { favoriteExerciseIds: willBeFavorite ? arrayUnion(id) : arrayRemove(id) }, { merge: true });
      } else {
        // Primera vez: se guarda la lista completa (incluidas las estrellas
        // antiguas) para que a partir de aquí sea solo de este entrenador.
        const next = new Set(favoriteIds);
        if (willBeFavorite) next.add(id); else next.delete(id);
        await setDoc(ref, { favoriteExerciseIds: [...next] }, { merge: true });
      }
    } catch (err) {
      console.error('Error guardando favorito:', err);
      toast.error('No se pudo guardar el favorito.');
    }
  }, [currentUser, favoriteIds, hasOwnList]);

  return { favoriteIds, isFavorite, toggleFavorite };
}
