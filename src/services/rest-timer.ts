/**
 * Temporizador de descanso entre series.
 *
 * Estado a nivel de módulo (sin contexto de React); las pantallas lo leen con `useRestTimer()`.
 * El tiempo restante siempre sale de `endsAt - ahora`, nunca de contar ticks, así que no se desfasa
 * aunque la app pase un rato en segundo plano. El aviso con el teléfono bloqueado o en otra app lo da
 * una notificación local programada para `endsAt`. Mientras corre, otra notificación muestra la cuenta
 * regresiva fuera de la app (módulo nativo `rest-countdown`, solo en el APK). El estado se guarda en
 * `settings` para que la cuenta sobreviva a que se cierre la app.
 */
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { palette } from '@/constants/theme';
import type { Db } from '@/db/database';
import { getSetting, setSetting } from '@/db/repo';

import { hideRestCountdown, showRestCountdown } from '../../modules/rest-countdown';

export interface RestTimerState {
  endsAt: number;
  totalSeconds: number;
  exerciseName: string | null;
  notificationId: string | null;
}

interface Snapshot {
  state: RestTimerState | null;
  /** Momento de la última actualización. El restante se calcula contra esto para que el render sea puro. */
  now: number;
}

interface PersistedTimer extends RestTimerState {
  nextUp: string | null;
}

/** Permiso de notificaciones, que es lo que permite avisar con el teléfono bloqueado. */
export interface NotificationAccess {
  /** null mientras no se sabe. En web siempre true: ahí no hay avisos que perder. */
  granted: boolean | null;
  /** Si el sistema todavía deja mostrar el diálogo del permiso. */
  canAskAgain: boolean;
}

// Los enums existen en el paquete, pero el plugin de imports de ESLint no los ve a través de su `export *`.
// eslint-disable-next-line import/namespace
const { AndroidImportance, AndroidNotificationVisibility } = Notifications;

const CHANNEL_ID = 'rest-timer';
const SETTING_KEY = 'rest_timer';
const TICK_MS = 500;
const MIN_REMAINING_MS = 5000;
/** Si el descanso terminó hace más que esto (la app estaba en segundo plano), ya avisó la notificación. */
const LATE_HAPTIC_MS = 3000;
const DEFAULT_BODY = 'Time for your next set.';

const isNative = Platform.OS !== 'web';

let snapshot: Snapshot = { state: null, now: Date.now() };
let nextUp: string | null = null;
/** La notificación que de verdad está programada en el sistema (puede ir un paso atrás del estado). */
let scheduledId: string | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
let finishHapticFor: number | null = null;
let notificationsReady: Promise<void> | null = null;
/** true cuando el canal propio existe; si no, se usa el canal por defecto. */
let channelReady = false;
/** Cola para que programar, cancelar y guardar nunca se crucen entre sí. */
let queue: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
let access: NotificationAccess = { granted: isNative ? null : true, canAskAgain: false };
const accessListeners = new Set<() => void>();

// ---------------------------------------------------------------------------
// Store

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): Snapshot {
  return snapshot;
}

function hasTimer(): boolean {
  return snapshot.state !== null;
}

function emit(): void {
  for (const listener of listeners) listener();
}

function setTimerState(state: RestTimerState | null): void {
  snapshot = { state, now: Date.now() };
  updateTicker();
  emit();
}

function updateTicker(): void {
  const running = snapshot.state !== null && snapshot.now < snapshot.state.endsAt;
  if (running && ticker === null) {
    ticker = setInterval(tick, TICK_MS);
  } else if (!running && ticker !== null) {
    clearInterval(ticker);
    ticker = null;
  }
}

/**
 * Al llegar a cero el descanso se borra solo: no queda un "terminado" que haya que cerrar. El aviso
 * de fin ya lo dio la notificación (o la vibración, con la app al frente) y la notificación con la
 * cuenta la quita el servicio nativo. No se cancela nada programado: eso borraría de la bandeja el
 * aviso de "Rest over" recién mostrado. Lo guardado en la base se limpia al iniciar (`initRestTimer`
 * descarta un descanso vencido).
 */
function tick(): void {
  const { state } = snapshot;
  const now = Date.now();
  if (state && now >= state.endsAt) {
    if (finishHapticFor !== state.endsAt) {
      finishHapticFor = state.endsAt;
      if (now - state.endsAt < LATE_HAPTIC_MS) hapticSuccess();
    }
    nextUp = null;
    setTimerState(null);
    return;
  }
  snapshot = { state, now };
  updateTicker();
  emit();
}

// Al volver a la app, el tiempo se pone al día de inmediato (y un descanso vencido desaparece) en
// vez de mostrar por un instante lo que quedaba al salir.
if (isNative) {
  AppState.addEventListener('change', (appState) => {
    if (appState === 'active' && snapshot.state !== null) tick();
  });
}

function subscribeAccess(listener: () => void): () => void {
  accessListeners.add(listener);
  return () => {
    accessListeners.delete(listener);
  };
}

function getAccess(): NotificationAccess {
  return access;
}

function setAccess(status: { granted: boolean; canAskAgain: boolean }): void {
  if (status.granted === access.granted && status.canAskAgain === access.canAskAgain) return;
  access = { granted: status.granted, canAskAgain: status.canAskAgain };
  for (const listener of accessListeners) listener();
}

async function refreshAccess(): Promise<void> {
  if (!isNative) return;
  try {
    setAccess(await Notifications.getPermissionsAsync());
  } catch {
    // Se queda con lo último que se supo.
  }
}

function enqueue(task: () => Promise<void>): Promise<void> {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

// ---------------------------------------------------------------------------
// Efectos (notificaciones, vibración, guardado). Nada de esto puede romper el registro de una serie.

function hapticSuccess(): void {
  if (!isNative) return;
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {
    // Sin vibración no pasa nada.
  }
}

function setupNotifications(): Promise<void> {
  if (!isNative) return Promise.resolve();
  notificationsReady ??= (async () => {
    try {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      // En Android 13+ el permiso solo se puede pedir después de crear al menos un canal.
      if (Platform.OS === 'android') {
        try {
          await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
            name: 'Rest',
            description: 'Alerts you when the rest between sets is over.',
            importance: AndroidImportance.HIGH,
            vibrationPattern: [0, 400, 200, 400],
            enableVibrate: true,
            lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          });
          channelReady = true;
        } catch (error) {
          // En Expo Go crear un canal falla siempre (visto en el emulador, incluso con la
          // configuración mínima). Se sigue igual: el aviso sale por el canal por defecto.
          console.warn('Could not create the rest notification channel', error);
        }
      }
      const current = await Notifications.getPermissionsAsync();
      setAccess(
        !current.granted && current.canAskAgain
          ? await Notifications.requestPermissionsAsync()
          : current,
      );
    } catch (error) {
      console.warn('Could not set up rest notifications', error);
    }
  })();
  return notificationsReady;
}

async function scheduleAt(endsAt: number, body: string): Promise<string | null> {
  if (!isNative) return null;
  try {
    await setupNotifications();
    let delivery: Notifications.NotificationDelivery = 'bestEffort';
    try {
      // 'alarmClock' no lo retrasa el ahorro de batería; sin el permiso de alarmas exactas cae solo a 'bestEffort'.
      const exact = await Notifications.getExactAlarmPermissionsAsync();
      if (exact.granted) delivery = 'alarmClock';
    } catch {
      // Se queda en 'bestEffort'.
    }
    return await Notifications.scheduleNotificationAsync({
      content: { title: 'Rest over', body, data: { type: 'rest-timer' } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(endsAt),
        channelId: channelReady ? CHANNEL_ID : undefined,
        delivery,
      },
    });
  } catch (error) {
    console.warn('Could not schedule the rest notification', error);
    return null;
  }
}

async function cancelNotification(id: string): Promise<void> {
  if (!isNative) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Ya no existía.
  }
  try {
    // Si ya se mostró, también se quita de la bandeja.
    await Notifications.dismissNotificationAsync(id);
  } catch {
    // No estaba a la vista.
  }
}

/** La cuenta regresiva fuera de la app: se muestra mientras el descanso corre y se quita si no. */
function syncCountdown(target: RestTimerState | null): void {
  if (!isNative) return;
  try {
    if (target && target.endsAt > Date.now()) {
      showRestCountdown({
        endsAt: target.endsAt,
        label: target.exerciseName,
        text: nextUp,
        color: palette.light.accent,
      });
    } else {
      hideRestCountdown();
    }
  } catch (error) {
    console.warn('Could not update the rest countdown', error);
  }
}

async function persist(db: Db): Promise<void> {
  const { state } = snapshot;
  const value: PersistedTimer | null = state ? { ...state, nextUp } : null;
  try {
    await setSetting(db, SETTING_KEY, value ? JSON.stringify(value) : null);
  } catch (error) {
    console.warn('Could not save the rest timer', error);
  }
}

/** Deja la notificación programada y lo guardado en la base de acuerdo con el estado actual. */
function syncNotification(db: Db): Promise<void> {
  return enqueue(async () => {
    const target = snapshot.state;
    syncCountdown(target);
    if (scheduledId !== null) {
      const previous = scheduledId;
      scheduledId = null;
      await cancelNotification(previous);
    }
    let id: string | null = null;
    if (target && target.endsAt > Date.now()) {
      id = await scheduleAt(target.endsAt, nextUp ?? DEFAULT_BODY);
    }
    if (snapshot.state === target) {
      scheduledId = id;
      if (target && target.notificationId !== id) setTimerState({ ...target, notificationId: id });
    } else if (id !== null) {
      // El estado cambió mientras se programaba; la sincronización que ya está en cola se encarga.
      await cancelNotification(id);
    }
    await persist(db);
  });
}

// ---------------------------------------------------------------------------
// API pública

export function useRestTimer(): {
  state: RestTimerState | null;
  remainingSeconds: number;
} {
  const { state, now } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  if (!state) return { state: null, remainingSeconds: 0 };
  return { state, remainingSeconds: Math.max(0, Math.ceil((state.endsAt - now) / 1000)) };
}

/** true mientras corre un descanso. No se vuelve a renderizar en cada tick. */
export function useHasRestTimer(): boolean {
  return useSyncExternalStore(subscribe, hasTimer, hasTimer);
}

/**
 * Estado del permiso de notificaciones. Se vuelve a consultar al montar y cada vez que la app vuelve
 * al frente (por ejemplo, después de cambiarlo en los ajustes del sistema).
 */
export function useNotificationAccess(): NotificationAccess {
  const value = useSyncExternalStore(subscribeAccess, getAccess, getAccess);
  useEffect(() => {
    if (!isNative) return;
    void refreshAccess();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshAccess();
    });
    return () => subscription.remove();
  }, []);
  return value;
}

/** Vuelve a pedir el permiso si el sistema todavía lo deja; si no, abre los ajustes de la app. */
export async function enableNotifications(): Promise<void> {
  if (!isNative) return;
  try {
    // En Android 13+ el diálogo solo aparece si ya existe el canal.
    await setupNotifications();
    const current = await Notifications.getPermissionsAsync();
    setAccess(current);
    if (current.granted) return;
    if (current.canAskAgain) {
      setAccess(await Notifications.requestPermissionsAsync());
      return;
    }
    await Linking.openSettings();
  } catch (error) {
    console.warn('Could not turn on rest notifications', error);
  }
}

export async function initRestTimer(db: Db): Promise<void> {
  await setupNotifications();
  await enqueue(async () => {
    if (snapshot.state !== null) return;
    let saved: Partial<PersistedTimer> | null = null;
    try {
      const raw = await getSetting(db, SETTING_KEY);
      saved = raw ? (JSON.parse(raw) as Partial<PersistedTimer>) : null;
    } catch {
      saved = null;
    }
    if (!saved || typeof saved.endsAt !== 'number' || typeof saved.totalSeconds !== 'number') return;
    if (saved.endsAt <= Date.now()) {
      try {
        await setSetting(db, SETTING_KEY, null);
      } catch {
        // Se limpia la próxima vez.
      }
      return;
    }
    nextUp = saved.nextUp ?? null;
    scheduledId = saved.notificationId ?? null;
    setTimerState({
      endsAt: saved.endsAt,
      totalSeconds: saved.totalSeconds,
      exerciseName: saved.exerciseName ?? null,
      notificationId: scheduledId,
    });
  });
}

export async function startRestTimer(
  db: Db,
  seconds: number,
  info: { exerciseName?: string; nextUp?: string } = {},
): Promise<void> {
  const total = Math.max(1, Math.round(seconds));
  nextUp = info.nextUp ?? null;
  setTimerState({
    endsAt: Date.now() + total * 1000,
    totalSeconds: total,
    exerciseName: info.exerciseName ?? null,
    notificationId: null,
  });
  await syncNotification(db);
}

export async function adjustRestTimer(db: Db, deltaSeconds: number): Promise<void> {
  const { state } = snapshot;
  if (!state) return;
  const now = Date.now();
  const remaining = state.endsAt - now;
  if (remaining <= 0) return;
  // Restar nunca alarga el descanso: si ya quedan menos de 5 s, se queda como está.
  const floor = Math.min(remaining, MIN_REMAINING_MS);
  const nextRemaining = Math.max(floor, remaining + deltaSeconds * 1000);
  const applied = nextRemaining - remaining;
  setTimerState({
    ...state,
    endsAt: now + nextRemaining,
    totalSeconds: Math.max(
      Math.ceil(nextRemaining / 1000),
      Math.round(state.totalSeconds + applied / 1000),
    ),
  });
  await syncNotification(db);
}

export async function stopRestTimer(db: Db): Promise<void> {
  nextUp = null;
  if (snapshot.state !== null) setTimerState(null);
  await syncNotification(db);
}
