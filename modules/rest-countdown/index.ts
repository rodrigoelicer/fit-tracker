/**
 * Notificación con la cuenta regresiva del descanso (solo Android, módulo nativo propio).
 *
 * En Expo Go y en web el módulo no existe: las funciones no hacen nada y el descanso se sigue
 * viendo solo dentro de la app.
 */
import { NativeModule, requireOptionalNativeModule } from 'expo';

declare class RestCountdownModule extends NativeModule {
  show(endsAt: number, title: string, text: string | null, color: string | null): void;
  hide(): void;
}

const native = requireOptionalNativeModule<RestCountdownModule>('RestCountdown');

export interface RestCountdown {
  /** Fin del descanso, en milisegundos como `Date.now()`. */
  endsAt: number;
  title: string;
  text?: string | null;
  /** Color de acento, '#RRGGBB'. */
  color?: string | null;
}

/** Muestra la cuenta regresiva o la reemplaza si ya estaba (después de +30 s, por ejemplo). */
export function showRestCountdown({ endsAt, title, text = null, color = null }: RestCountdown): void {
  native?.show(endsAt, title, text, color);
}

export function hideRestCountdown(): void {
  native?.hide();
}
