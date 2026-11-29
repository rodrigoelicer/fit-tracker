import { useIsFocused } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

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
  /**
   * Versión de los datos (ver `getDataVersion`) con la que se leyó `data`; -1 antes de la primera
   * lectura. Sirve para saber si lo que se muestra ya refleja una escritura reciente.
   */
  version: number;
}

/** Versión actual de los datos. Sube con cada escritura hecha con `useWrite`. */
export function getDataVersion(): number {
  return getVersion();
}

/**
 * Lee de la base y vuelve a leer cuando cambian `deps` o cuando alguien escribe con `useWrite`.
 *
 *   const { data: exercises } = useQuery((db) => listExercises(db));
 *   const { data: workout } = useQuery((db) => getWorkoutDetail(db, id), [id]);
 *
 * Las pestañas siguen montadas aunque no se vean, y una pantalla tapada por otra también. Para que
 * cada serie confirmada no relea todo el historial en pantallas ocultas, una pantalla sin foco no
 * relee: se pone al día cuando vuelve a tener foco. La primera lectura se hace siempre.
 */
export function useQuery<T>(
  query: (db: Db) => Promise<T>,
  deps: readonly unknown[] = [],
): QueryState<T> {
  const db = useDb();
  const focused = useIsFocused();
  const version = useSyncExternalStore(subscribe, getVersion, getVersion);
  const hasFetched = useRef(false);
  const [state, setState] = useState<QueryState<T>>({
    data: undefined,
    loading: true,
    error: null,
    version: -1,
  });

  useEffect(() => {
    if (!focused && hasFetched.current) return;
    hasFetched.current = true;
    let cancelled = false;
    query(db)
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: null, version });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const asError = error instanceof Error ? error : new Error(String(error));
        setState((previous) => ({ ...previous, loading: false, error: asError }));
      });
    return () => {
      cancelled = true;
    };
    // `query` cambia en cada render; lo que decide cuándo releer son `deps`, `version` y el foco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, version, focused, ...deps]);

  return state;
}

/**
 * Todas las escrituras de la app pasan por esta cola, una a la vez. Las transacciones de
 * expo-sqlite no son exclusivas: si una acción abriera una transacción mientras otra sigue
 * abierta (por ejemplo empezar una sesión durante una importación larga), la segunda fallaría y
 * su rollback desharía la primera a medias.
 */
let writeQueue: Promise<void> = Promise.resolve();

/**
 * Devuelve una función para escribir en la base: ejecuta la acción (después de las que estén en
 * curso) y avisa a las pantallas que vuelvan a leer.
 *
 *   const write = useWrite();
 *   await write((db) => updateSet(db, set.id, { reps: 12 }));
 *
 * No llamar a `write` dentro de la acción de otro `write`: la de adentro quedaría esperando a la
 * de afuera para siempre.
 */
export function useWrite(): <T>(action: (db: Db) => Promise<T>) => Promise<T> {
  const db = useDb();
  return (action) => {
    const run = writeQueue.then(() => action(db));
    writeQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run.finally(invalidate);
  };
}
