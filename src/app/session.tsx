import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  StyleSheet,
  TextInput,
  View,
  type ViewInstance,
} from 'react-native';

import { ExerciseCard } from '@/components/session/exercise-card';
import { RestTimerBar } from '@/components/session/rest-timer-bar';
import {
  completesRecord,
  focusAfterRemoving,
  INITIAL_FOCUS,
  nextPlanned,
  plannedSets,
  plannedUpdatesOnConfirm,
  resolveFocus,
  revealOffset,
  sessionTitle,
  workoutProgress,
  type FocusRequest,
} from '@/components/session/session-logic';
import { Button, IconButton } from '@/components/ui/button';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { Screen, type ScreenScrollView } from '@/components/ui/screen';
import { Sheet, SheetAction } from '@/components/ui/sheet';
import { Txt } from '@/components/ui/txt';
import { fontSize, spacing, touchTarget, useTheme } from '@/constants/theme';
import type { Db } from '@/db/database';
import { getDataVersion, useDb, useQuery, useWrite } from '@/db/hooks';
import { getExerciseBests, type ExerciseBests } from '@/db/records';
import { deleteSet, updateSet, updateWorkout } from '@/db/repo';
import {
  addPlannedSet,
  completeSet,
  discardWorkout,
  finishWorkout,
  isEditingWorkout,
  getActiveWorkout,
} from '@/db/session';
import type { SetRow, SetValues, WorkoutExerciseDetail } from '@/db/types';
import { todayIso } from '@/domain/dates';
import { initRestTimer, startRestTimer, stopRestTimer, useHasRestTimer } from '@/services/rest-timer';

/**
 * Después de confirmar una serie la pantalla cambia bajo el dedo (se cierra el editor, se abre el
 * siguiente, aparece el temporizador). Durante este rato se ignoran los toques: el segundo de un
 * doble toque caería sobre otra cosa.
 */
const INPUT_COOLDOWN_MS = 600;
/** La nota se guarda sola cuando se deja de escribir este rato. */
const NOTE_SAVE_DELAY_MS = 800;

async function loadSession(db: Db) {
  const workout = await getActiveWorkout(db);
  if (!workout) return null;
  // Lo de la última vez no se muestra aparte: las series planificadas ya vienen con esos valores.
  // Por ejercicio (id de exercises): lo mejor antes de esta sesión, para marcar récords.
  const bests: Record<number, ExerciseBests> = {};
  for (const entry of workout.exercises) {
    if (!(entry.exerciseId in bests)) {
      bests[entry.exerciseId] = await getExerciseBests(db, entry.exerciseId, workout.id);
    }
  }
  return { workout, bests, editing: await isEditingWorkout(db, workout.id) };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function lightHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    // Sin vibración no pasa nada.
  }
}

function successHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {
    // Sin vibración no pasa nada.
  }
}

/**
 * Desplaza el scroll lo justo para que `target` se vea entero. El temporizador va fuera del scroll,
 * así que la parte visible ya termina sobre él.
 */
function revealInScroll(scroll: ScreenScrollView | null, target: ViewInstance): void {
  const content = scroll?.getInnerViewRef();
  if (!scroll || !content) return;
  try {
    scroll.measureInWindow((_x, viewTop, _width, viewHeight) => {
      content.measureInWindow((_cx, contentTop) => {
        target.measureInWindow((_tx, targetTop, _tw, targetHeight) => {
          const top = targetTop - contentTop;
          const y = revealOffset(
            { top, bottom: top + targetHeight },
            viewTop - contentTop,
            viewHeight,
            spacing.lg,
          );
          if (y !== null) scroll.scrollTo({ y, animated: true });
        });
      });
    });
  } catch {
    // Sin medidas no se desplaza; se puede hacer a mano.
  }
}

export default function SessionScreen() {
  useKeepAwake();
  const db = useDb();
  const write = useWrite();
  const router = useRouter();
  const { colors } = useTheme();
  const hasTimer = useHasRestTimer();
  const { data, error, version } = useQuery(loadSession);
  const scrollRef = useRef<ScreenScrollView>(null);

  // Estado de la pantalla, nunca de la base: qué serie tiene el editor, el borrador de la nota.
  const [focus, setFocus] = useState<FocusRequest>(INITIAL_FOCUS);
  const [writing, setWriting] = useState(false);
  const [inert, setInert] = useState(false);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** Ejercicios (id de workout_exercises) que el usuario abrió tocando su nombre. */
  const [openedByHand, setOpenedByHand] = useState<ReadonlySet<number>>(() => new Set());

  // Copias para los toques, que pueden llegar antes del siguiente render.
  const writingNow = useRef(false);
  const inertUntil = useRef(0);
  const inertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** La serie a la que ya se desplazó la pantalla; solo se vuelve a desplazar si cambia el foco. */
  const scrolledFor = useRef<number | null>(null);
  const editorView = useRef<ViewInstance | null>(null);
  const pendingNote = useRef<(() => Promise<unknown>) | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickerOpening = useRef(false);

  useEffect(() => {
    void initRestTimer(db);
  }, [db]);

  const flushNote = useCallback(() => {
    if (noteTimer.current !== null) {
      clearTimeout(noteTimer.current);
      noteTimer.current = null;
    }
    const save = pendingNote.current;
    if (!save) return;
    pendingNote.current = null;
    save().catch((error: unknown) => notify("Couldn't save the note", errorMessage(error)));
  }, []);

  // En Android, "atrás" con el teclado abierto solo lo cierra; el segundo "atrás" saca la pantalla
  // sin que el campo reciba el blur. Por eso la nota también se guarda al perder el foco o desmontar.
  const onScreenFocus = useCallback(() => {
    pickerOpening.current = false;
    return flushNote;
  }, [flushNote]);
  useFocusEffect(onScreenFocus);
  useEffect(() => flushNote, [flushNote]);

  const workout = data?.workout ?? null;
  const editing = data?.editing ?? false;
  const planned = workout ? plannedSets(workout) : [];
  const shown = workout
    ? resolveFocus(workout, focus, error ? Number.POSITIVE_INFINITY : version)
    : { set: null, pending: false };
  const busy = writing || shown.pending;

  const isLocked = () => writingNow.current || Date.now() < inertUntil.current;

  /** Ignora los toques hasta el próximo `blockInputFor`. */
  const holdInput = () => {
    if (inertTimer.current !== null) clearTimeout(inertTimer.current);
    inertTimer.current = null;
    inertUntil.current = Number.POSITIVE_INFINITY;
    setInert(true);
  };

  /** Ignora los toques durante `ms` desde ahora (0 los vuelve a aceptar de inmediato). */
  const blockInputFor = (ms: number) => {
    if (inertTimer.current !== null) clearTimeout(inertTimer.current);
    inertTimer.current = null;
    inertUntil.current = Date.now() + ms;
    setInert(ms > 0);
    if (ms > 0) {
      inertTimer.current = setTimeout(() => {
        inertTimer.current = null;
        setInert(false);
      }, ms);
    }
  };

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  /**
   * Mueve el foco sin escribir nada: lo que se elige ya está en los datos que se muestran. El editor
   * nuevo se abre bajo el dedo (su botón de quitar la serie queda cerca de donde estaba la fila, y
   * al tocar un ejercicio cerrado, sus contadores), así que también aquí se ignora un segundo toque.
   */
  const requestFocus = (setId: number | null, returnTo: number | null) => {
    const holdId = shown.set?.id ?? null;
    setFocus((current) => ({ setId, minVersion: current.minVersion, holdId, returnTo }));
    blockInputFor(INPUT_COOLDOWN_MS);
  };

  /**
   * Escribe y después mueve el foco a `nextFocus(resultado)`. El foco queda pendiente hasta que los
   * datos reflejan la escritura; mientras, se sigue viendo el editor actual, ocupado. `returnTo` es
   * la serie a la que vuelve el editor si queda corrigiendo una hecha.
   */
  const focusWrite = async <T,>(
    action: (db: Db) => Promise<T>,
    failure: string,
    nextFocus: (result: T) => number | null,
    returnTo: number | null = null,
  ): Promise<boolean> => {
    if (isLocked()) return false;
    writingNow.current = true;
    setWriting(true);
    holdInput();
    const holdId = shown.set?.id ?? null;
    try {
      const result = await write(action);
      setFocus({ setId: nextFocus(result), minVersion: getDataVersion(), holdId, returnTo });
      blockInputFor(INPUT_COOLDOWN_MS);
      return true;
    } catch (error) {
      blockInputFor(0);
      notify(failure, errorMessage(error));
      return false;
    } finally {
      writingNow.current = false;
      setWriting(false);
    }
  };

  const handleConfirm = async (entry: WorkoutExerciseDetail, set: SetRow, values: SetValues) => {
    if (!workout || !data || isLocked()) return;
    // Una serie hecha que se reabrió se corrige: sigue hecha, con su hora, sin reiniciar el descanso.
    const correcting = set.done;
    const record =
      !correcting && completesRecord(entry, set, values, data.bests[entry.exerciseId] ?? null);
    if (!record) lightHaptic();
    const updates = plannedUpdatesOnConfirm(workout, entry, set, values);
    const next = correcting ? null : nextPlanned(workout, set);
    const returnTo = focus.returnTo;
    const ok = await focusWrite(
      async (db) => {
        if (correcting) {
          await updateSet(db, set.id, {
            weightKg: values.weightKg ?? null,
            reps: values.reps ?? null,
            bandReps: values.bandReps ?? null,
            durationS: values.durationS ?? null,
            distanceKm: values.distanceKm ?? null,
          });
        } else {
          await completeSet(db, set.id, values);
        }
        for (const update of updates) {
          await updateSet(db, update.setId, update.values);
        }
      },
      "Couldn't save the set",
      () => (correcting ? returnTo : (next?.set.id ?? null)),
    );
    if (!ok) return;
    if (record) successHaptic();
    if (correcting) return;
    if (entry.exercise.restSeconds > 0) {
      const nextUp = next
        ? `Next: ${next.entry.exercise.name} · set ${next.setIndex + 1}`
        : undefined;
      void startRestTimer(db, entry.exercise.restSeconds, {
        exerciseName: entry.exercise.name,
        nextUp,
      });
    } else {
      void stopRestTimer(db);
    }
  };

  const handleSelect = (set: SetRow) => {
    if (isLocked()) return;
    if (!set.done) {
      requestFocus(set.id, null);
      return;
    }
    // Reabrir una serie hecha es solo de la pantalla; al cerrarla se vuelve a la que estaba en curso.
    const current = shown.set;
    requestFocus(set.id, current && !current.done ? current.id : focus.returnTo);
  };

  const handleCancelEdit = () => {
    if (isLocked()) return;
    requestFocus(focus.returnTo, null);
  };

  // Abrir o cerrar a mano no escribe ni mueve el editor, y bajo el dedo queda el mismo nombre: no
  // pasa por el bloqueo de toques, así se pueden abrir varios seguidos.
  const toggleByHand = (entryId: number) => {
    setOpenedByHand((current) => {
      const next = new Set(current);
      if (!next.delete(entryId)) next.add(entryId);
      return next;
    });
  };

  const handleAddSet = (entry: WorkoutExerciseDetail) => {
    void focusWrite(
      (db) => addPlannedSet(db, entry.id),
      "Couldn't add the set",
      (id) => id,
    );
  };

  const handleRemoveSet = async (set: SetRow) => {
    if (!workout || isLocked()) return;
    if (set.done) {
      const ok = await confirmAsync({
        title: 'Remove set',
        message: 'This set is already done. It will be deleted from the workout.',
        confirmLabel: 'Remove',
        destructive: true,
      });
      if (!ok) return;
    }
    // Se quita desde el editor o manteniendo presionada una fila; si es otra, el editor no se mueve.
    const next = focusAfterRemoving(workout, set, shown.set?.id ?? null, focus.returnTo);
    await focusWrite(
      (db) => deleteSet(db, set.id),
      "Couldn't remove the set",
      () => next.setId,
      next.returnTo,
    );
  };

  const handleEditorLayout = (setId: number, view: ViewInstance) => {
    editorView.current = view;
    if (scrolledFor.current === setId) return;
    scrolledFor.current = setId;
    revealInScroll(scrollRef.current, view);
  };

  // Al abrir el teclado para escribir un valor, el botón "Hecho" quedaba detrás del teclado
  // (visto en el emulador): se vuelve a llevar el editor a la vista cuando el teclado ya subió.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      timer = setTimeout(() => {
        if (editorView.current) revealInScroll(scrollRef.current, editorView.current);
      }, 150);
    });
    return () => {
      subscription.remove();
      if (timer) clearTimeout(timer);
    };
  }, []);

  const changeNote = (text: string) => {
    setNoteDraft(text);
    if (!workout) return;
    const workoutId = workout.id;
    const note = text.trim() || null;
    pendingNote.current = () => write((db) => updateWorkout(db, workoutId, { note }));
    if (noteTimer.current !== null) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(flushNote, NOTE_SAVE_DELAY_MS);
  };

  const dropPendingNote = () => {
    if (noteTimer.current !== null) clearTimeout(noteTimer.current);
    noteTimer.current = null;
    pendingNote.current = null;
  };

  const openPicker = () => {
    if (!workout || pickerOpening.current || isLocked()) return;
    pickerOpening.current = true;
    router.push({ pathname: '/exercise-picker', params: { workoutId: String(workout.id) } });
  };

  const finish = async () => {
    if (!workout) return;
    const pending = planned.length;
    if (pending > 0) {
      const ok = await confirmAsync({
        title: 'Finish workout',
        message:
          pending === 1
            ? '1 set is not done yet. It will be discarded.'
            : `${pending} sets are not done yet. They will be discarded.`,
        confirmLabel: 'Finish',
      });
      if (!ok) return;
    }
    setLeaving(true);
    const note = noteDraft;
    dropPendingNote();
    try {
      await write(async (db) => {
        // La nota va en la misma escritura: así no queda un guardado pendiente para después.
        if (note !== null) {
          await updateWorkout(db, workout.id, { note: note.trim() || null });
        }
        await finishWorkout(db, workout.id);
      });
    } catch (error) {
      setLeaving(false);
      notify("Couldn't finish the workout", errorMessage(error));
      return;
    }
    void stopRestTimer(db);
    leave();
  };

  const discard = async () => {
    if (!workout) return;
    // Editando una sesión ya guardada se descartan los cambios, no la sesión.
    const ok = await confirmAsync(
      editing
        ? {
            title: 'Discard changes',
            message: 'The workout will go back to how it was before you edited it.',
            confirmLabel: 'Discard changes',
            destructive: true,
          }
        : {
            title: 'Discard workout',
            message: 'All sets in this workout will be deleted.',
            confirmLabel: 'Discard',
            destructive: true,
          },
    );
    if (!ok) return;
    setLeaving(true);
    dropPendingNote();
    try {
      await write((db) => discardWorkout(db, workout.id));
    } catch (error) {
      setLeaving(false);
      notify("Couldn't discard the workout", errorMessage(error));
      return;
    }
    void stopRestTimer(db);
    leave();
  };

  // Al terminar o descartar la sesión desaparece de la base antes de que se cierre la pantalla.
  if (leaving || data === undefined) {
    return (
      <Screen>
        {error ? <Txt color="danger">Could not load the workout: {error.message}</Txt> : null}
      </Screen>
    );
  }

  if (!workout || !data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Workout' }} />
        <View style={styles.empty}>
          <Txt variant="heading">No workout in progress</Txt>
          <Txt color="textSecondary">Start one from the Train tab.</Txt>
        </View>
        <Button title="Go back" onPress={leave} />
      </Screen>
    );
  }

  const focusedSetId = shown.set?.id ?? null;
  const progress = workoutProgress(workout);

  return (
    <Screen
      scrollRef={scrollRef}
      top={progress.total > 0 ? <SessionProgress {...progress} /> : undefined}
      footer={hasTimer ? <RestTimerBar inert={inert} /> : undefined}>
      <Stack.Screen
        options={{
          title: sessionTitle(workout, todayIso()),
          // "Finish" queda solo arriba; descartar, que casi no se usa, va en el menú.
          headerRight: () => (
            <View style={styles.headerActions}>
              <Button
                title={editing ? 'Save' : 'Finish'}
                variant="ghost"
                onPress={() => void finish()}
              />
              <IconButton
                icon="more_vert"
                label="More options"
                color="textSecondary"
                onPress={() => setMenuOpen(true)}
              />
            </View>
          ),
        }}
      />

      <View style={[styles.content, inert && styles.inert]}>
        {workout.exercises.length === 0 ? (
          <View style={styles.empty}>
            <Txt variant="bodyStrong">Empty workout</Txt>
            <Txt color="textSecondary">Add the first exercise to start logging sets.</Txt>
          </View>
        ) : null}

        {workout.exercises.length > 0 ? (
          <View>
            {workout.exercises.map((entry) => (
              <ExerciseCard
                key={entry.id}
                entry={entry}
                bests={data.bests[entry.exerciseId] ?? null}
                focusedSetId={focusedSetId}
                busy={busy}
                openedByHand={openedByHand.has(entry.id)}
                onToggleOpen={toggleByHand}
                onSelectSet={handleSelect}
                onConfirmSet={(e, set, values) => void handleConfirm(e, set, values)}
                onCancelEdit={handleCancelEdit}
                onAddSet={handleAddSet}
                onRemoveSet={(set) => void handleRemoveSet(set)}
                onEditorLayout={handleEditorLayout}
              />
            ))}
          </View>
        ) : null}

        <Button
          title="Add exercise"
          icon="add"
          variant="ghost"
          onPress={openPicker}
          style={styles.inlineAction}
        />

        <TextInput
          accessibilityLabel="Workout note"
          placeholder="Add a note"
          placeholderTextColor={colors.textMuted}
          // El borrador se queda: así el texto no parpadea mientras la base se vuelve a leer.
          value={noteDraft ?? workout.note ?? ''}
          onChangeText={changeNote}
          onBlur={flushNote}
          returnKeyType="done"
          style={[styles.note, { color: colors.text, borderBottomColor: colors.border }]}
        />
      </View>

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)}>
        <SheetAction
          title={editing ? 'Discard changes' : 'Discard workout'}
          icon="delete"
          destructive
          onPress={() => {
            // La hoja se cierra antes de preguntar: la confirmación no queda detrás de ella.
            setMenuOpen(false);
            void discard();
          }}
        />
      </Sheet>
    </Screen>
  );
}

/** Línea fina bajo la barra de arriba: series hechas sobre todas las de la sesión. */
function SessionProgress({ done, total }: { done: number; total: number }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${done} of ${total} sets done`}
      accessibilityValue={{ min: 0, max: total, now: done }}
      style={[styles.progressTrack, { backgroundColor: colors.border }]}>
      <View
        style={[
          styles.progressFill,
          { backgroundColor: colors.accent, width: `${Math.round((done / total) * 100)}%` },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm },
  inert: { pointerEvents: 'none' },
  empty: { gap: spacing.xs },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  // Con los márgenes de la pantalla, alineada con el contenido.
  progressTrack: {
    height: 3,
    marginHorizontal: spacing.lg,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 2 },
  // Alineado con el texto de arriba, sin el relleno del botón.
  inlineAction: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  // Sin caja: solo una línea fina abajo, para que no compita con las series.
  note: {
    minHeight: touchTarget,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 0,
    fontSize: fontSize.body,
  },
});
