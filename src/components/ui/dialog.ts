import { Alert, Platform } from 'react-native';

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** Texto del botón que confirma. Por defecto "Aceptar". */
  confirmLabel?: string;
  /** Marca la acción como destructiva (borrar, descartar). */
  destructive?: boolean;
}

/**
 * Pide confirmación y resuelve true si el usuario acepta. Usar siempre esto en vez de
 * `Alert.alert`, que en la versión web (la que se usa para revisar pantallas) no hace nada.
 */
export function confirmAsync(options: ConfirmOptions): Promise<boolean> {
  const { title, message, confirmLabel = 'Aceptar', destructive } = options;
  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm(message ? `${title}\n\n${message}` : title));
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        {
          text: confirmLabel,
          style: destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Muestra un mensaje con un solo botón. */
export function notify(title: string, message?: string): void {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}
