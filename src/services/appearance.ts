/**
 * Tema claro u oscuro elegido en Settings. Es una preferencia de este teléfono: se guarda fuera de
 * la base de datos de entrenamientos, así no viaja en los respaldos ni se pierde al restaurar uno,
 * y se puede leer sin esperar antes de dibujar la primera pantalla.
 */
import Storage from 'expo-sqlite/kv-store';
import { Appearance } from 'react-native';

export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_OPTIONS: { key: ThemePreference; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

const KEY = 'theme';

export function getThemePreference(): ThemePreference {
  try {
    const stored = Storage.getItemSync(KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

function apply(preference: ThemePreference): void {
  // `useColorScheme()` (y con él `useTheme()`) pasa a devolver lo elegido; con 'auto' vuelve a
  // seguir al sistema. En la versión web, que solo sirve para revisar pantallas, puede no existir.
  Appearance.setColorScheme?.(preference === 'system' ? 'auto' : preference);
}

/** Aplica lo guardado. Se llama una vez, al arrancar la app. */
export function applyThemePreference(): void {
  apply(getThemePreference());
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === 'system') Storage.removeItemSync(KEY);
    else Storage.setItemSync(KEY, preference);
  } catch {
    // Si no se pudo guardar, igual se aplica mientras la app siga abierta.
  }
  apply(preference);
}
