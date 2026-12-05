/**
 * Notificación con la cuenta regresiva del descanso (solo Android, módulo nativo propio). Mientras
 * dura el descanso, un servicio la actualiza cada segundo con el tiempo en el título ("1:52 · Dumbbell
 * curl"), que es lo que muestra la isla de HyperOS.
 *
 * En Expo Go y en web el módulo no existe: las funciones no hacen nada y el descanso se sigue
 * viendo solo dentro de la app.
 */
import { NativeModule, requireOptionalNativeModule } from 'expo';

declare class RestCountdownModule extends NativeModule {
  show(endsAt: number, label: string | null, text: string | null, color: string | null): void;
  hide(): void;
}

const native = requireOptionalNativeModule<RestCountdownModule>('RestCountdown');

export interface RestCountdown {
  /** Fin del descanso, en milisegundos como `Date.now()`. */
  endsAt: number;
  /** El ejercicio que se está descansando. Sin él, la notificación dice "Rest". */
  label?: string | null;
  /** La serie que sigue ("Next: …"). */
  text?: string | null;
  /** Color de acento, '#RRGGBB'. */
  color?: string | null;
}

/** Muestra la cuenta regresiva o la reemplaza si ya estaba (después de +30 s, por ejemplo). */
export function showRestCountdown({
  endsAt,
  label = null,
  text = null,
  color = null,
}: RestCountdown): void {
  native?.show(endsAt, label, text, color);
}

export function hideRestCountdown(): void {
  native?.hide();
}
