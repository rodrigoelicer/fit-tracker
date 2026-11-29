/**
 * Aviso global de "los datos cambiaron". Las pantallas leen con `useQuery` (ver hooks.ts), que
 * vuelve a consultar cada vez que alguien llama a `invalidate()` después de escribir.
 */
type Listener = () => void;

const listeners = new Set<Listener>();
let version = 0;

export function invalidate(): void {
  version += 1;
  for (const listener of listeners) listener();
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getVersion(): number {
  return version;
}
