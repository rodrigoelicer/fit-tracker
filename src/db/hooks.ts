import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState, useSyncExternalStore } from 'react';

import type { Db } from './database';
import { fromExpo } from './expo-db';
import { getVersion, invalidate, subscribe } from './store';

/** La base de datos de la app, lista para pasar a las funciones de `src/db`. */
export function useDb(): Db {
  return fromExpo(useSQLiteContext());
}

export interface QueryState<T> {
  /** undefined solo hasta que llega la primera respuesta; al recargar se conserva el dato anterior. */
  data: T | undefined;
  loading: boolean;
  error: Error | null;
}

/**
 * Lee de la base y vuelve a leer cuando cambian `deps` o cuando alguien llama a `invalidate()`.
 *
 *   const { data: exercises } = useQuery((db) => listExercises(db));
 *   const { data: workout } = useQuery((db) => getWorkoutDetail(db, id), [id]);
 */
export function useQuery<T>(
  query: (db: Db) => Promise<T>,
  deps: readonly unknown[] = [],
): QueryState<T> {
  const db = useDb();
  const version = useSyncExternalStore(subscribe, getVersion, getVersion);
  const [state, setState] = useState<QueryState<T>>({
    data: undefined,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;
    query(db)
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const asError = error instanceof Error ? error : new Error(String(error));
        setState((previous) => ({ data: previous.data, loading: false, error: asError }));
      });
    return () => {
      cancelled = true;
    };
    // `query` cambia en cada render; lo que decide cuándo releer son `deps` y `version`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, version, ...deps]);

  return state;
}

/**
 * Devuelve una función para escribir en la base: ejecuta la acción y avisa a todas las pantallas
 * que vuelvan a leer.
 *
 *   const write = useWrite();
 *   await write((db) => updateSet(db, set.id, { reps: 12 }));
 */
export function useWrite(): <T>(action: (db: Db) => Promise<T>) => Promise<T> {
  const db = useDb();
  return async (action) => {
    try {
      return await action(db);
    } finally {
      invalidate();
    }
  };
}
