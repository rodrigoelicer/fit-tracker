import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, TextInput } from 'react-native';

import { ExerciseCard } from '@/components/session/exercise-card';
import { RestTimerBar } from '@/components/session/rest-timer-bar';
import { nextPlanned, plannedSets, setsToRetarget } from '@/components/session/session-logic';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { fontSize, radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import type { Db } from '@/db/database';
import { useDb, useQuery, useWrite } from '@/db/hooks';
import { deleteWorkout, updateSet, updateWorkout } from '@/db/repo';
import { completeSet, finishWorkout, getActiveWorkout, lastPerformedSets, uncompleteSet } from '@/db/session';
import type { SetRow, SetValues, WorkoutExerciseDetail } from '@/db/types';
import { formatDayShort } from '@/domain/dates';
import { summarizeSets } from '@/domain/format';
import { initRestTimer, startRestTimer, stopRestTimer, useHasRestTimer } from '@/services/rest-timer';

async function loadSession(db: Db) {
  const workout = await getActiveWorkout(db);
  if (!workout) return null;
  // Por ejercicio de la sesión (id de workout_exercises): lo que hizo la última vez.
  const lastTimes: Record<number, string> = {};
  for (const entry of workout.exercises) {
    const sets = await lastPerformedSets(db, entry.exerciseId, workout.id);
    const text = summarizeSets(sets, entry.exercise);
    if (text) lastTimes[entry.id] = text;
  }
  return { workout, lastTimes };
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

export default function SessionScreen() {
  useKeepAwake();
  const db = useDb();
  const write = useWrite();
  const router = useRouter();
  const { colors } = useTheme();
  const hasTimer = useHasRestTimer();
  const { data, error } = useQuery(loadSession);

  // Estado local solo para lo que se está editando: qué serie tiene el foco, el borrador de la nota.
  const [focusedSetId, setFocusedSetId] = useState<number | null>(null);
  // Series hechas que se reabrieron para corregirlas: al confirmarlas no se reinicia el descanso.
  const [reopenedIds, setReopenedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  // Un doble toque en "Hecho" no debe confirmar dos series.
  const completing = useRef(false);

  useEffect(() => {
    void initRestTimer(db);
  }, [db]);

  const workout = data?.workout ?? null;
  const planned = workout ? plannedSets(workout) : [];
  const focused = planned.find((ref) => ref.set.id === focusedSetId) ?? planned[0] ?? null;

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const saveNote = async (text: string) => {
    if (!workout) return;
    const note = text.trim() || null;
    if (note === (workout.note ?? null)) return;
    try {
      await write((db) => updateWorkout(db, workout.id, { note }));
    } catch (error) {
      notify('No se pudo guardar la nota', errorMessage(error));
    }
  };

  const handleComplete = async (entry: WorkoutExerciseDetail, set: SetRow, values: SetValues) => {
    if (!workout || completing.current) return;
    completing.current = true;
    lightHaptic();
    const isCorrection = reopenedIds.includes(set.id);
    const retarget = setsToRetarget(entry, set, values);
    const next = nextPlanned(workout, set);
    setBusy(true);
    try {
      await write(async (db) => {
        await completeSet(db, set.id, values);
        for (const other of retarget) {
          await updateSet(db, other.id, { weightKg: values.weightKg ?? null });
        }
      });
    } catch (error) {
      notify('No se pudo guardar la serie', errorMessage(error));
      return;
    } finally {
      completing.current = false;
      setBusy(false);
    }
    setFocusedSetId(next?.set.id ?? null);
    if (isCorrection) {
      setReopenedIds((ids) => ids.filter((id) => id !== set.id));
      return;
    }
    if (entry.exercise.restSeconds > 0) {
      const nextUp = next
        ? `Sigue: ${next.entry.exercise.name} · serie ${next.setIndex + 1}`
        : undefined;
      void startRestTimer(db, entry.exercise.restSeconds, {
        exerciseName: entry.exercise.name,
        nextUp,
      });
    } else {
      void stopRestTimer(db);
    }
  };

  const handleReopen = async (set: SetRow) => {
    try {
      await write((db) => uncompleteSet(db, set.id));
    } catch (error) {
      notify('No se pudo abrir la serie', errorMessage(error));
      return;
    }
    setFocusedSetId(set.id);
    setReopenedIds((ids) => (ids.includes(set.id) ? ids : [...ids, set.id]));
  };

  const finish = async () => {
    if (!workout) return;
    const pending = planned.length;
    if (pending > 0) {
      const ok = await confirmAsync({
        title: 'Terminar sesión',
        message:
          pending === 1
            ? 'Queda 1 serie sin hacer. Se va a descartar.'
            : `Quedan ${pending} series sin hacer. Se van a descartar.`,
        confirmLabel: 'Terminar',
      });
      if (!ok) return;
    }
    setLeaving(true);
    try {
      await write(async (db) => {
        // Con el teclado abierto, tocar "Terminar" no dispara el blur de la nota.
        if (noteDraft !== null) {
          await updateWorkout(db, workout.id, { note: noteDraft.trim() || null });
        }
        await finishWorkout(db, workout.id);
      });
    } catch (error) {
      setLeaving(false);
      notify('No se pudo terminar la sesión', errorMessage(error));
      return;
    }
    void stopRestTimer(db);
    leave();
  };

  const discard = async () => {
    if (!workout) return;
    const ok = await confirmAsync({
      title: 'Descartar sesión',
      message: 'Se borran todas las series de esta sesión.',
      confirmLabel: 'Descartar',
      destructive: true,
    });
    if (!ok) return;
    setLeaving(true);
    try {
      await write((db) => deleteWorkout(db, workout.id));
    } catch (error) {
      setLeaving(false);
      notify('No se pudo descartar la sesión', errorMessage(error));
      return;
    }
    void stopRestTimer(db);
    leave();
  };

  // Al terminar o descartar la sesión desaparece de la base antes de que se cierre la pantalla.
  if (leaving || data === undefined) {
    return (
      <Screen>
        {error ? <Txt color="danger">No se pudo cargar la sesión: {error.message}</Txt> : null}
      </Screen>
    );
  }

  if (!workout || !data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Sesión' }} />
        <Card>
          <Txt variant="heading">No hay sesión en curso</Txt>
          <Txt color="textSecondary">Empieza una desde la pestaña Entrenar.</Txt>
          <Button title="Volver al inicio" onPress={leave} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen footer={hasTimer ? <RestTimerBar /> : undefined}>
      <Stack.Screen
        options={{
          title: formatDayShort(workout.date),
          headerRight: () => (
            <Button title="Terminar" variant="ghost" onPress={() => void finish()} />
          ),
        }}
      />

      {workout.title ? (
        <Txt variant="label" color="textSecondary">
          {workout.title}
        </Txt>
      ) : null}

      {workout.exercises.length === 0 ? (
        <Card>
          <Txt variant="bodyStrong">Sesión vacía</Txt>
          <Txt color="textSecondary">Agrega el primer ejercicio para empezar a anotar series.</Txt>
        </Card>
      ) : null}

      {workout.exercises.map((entry) => (
        <ExerciseCard
          key={entry.id}
          entry={entry}
          lastTime={data.lastTimes[entry.id] ?? null}
          focusedSetId={focused?.set.id ?? null}
          busy={busy}
          onFocusSet={setFocusedSetId}
          onCompleteSet={(e, set, values) => void handleComplete(e, set, values)}
          onReopenSet={(set) => void handleReopen(set)}
        />
      ))}

      <Button
        title="Agregar ejercicio"
        icon="add"
        variant="secondary"
        onPress={() =>
          router.push({ pathname: '/exercise-picker', params: { workoutId: String(workout.id) } })
        }
      />

      <TextInput
        accessibilityLabel="Nota de la sesión"
        placeholder="Nota de la sesión (opcional)"
        placeholderTextColor={colors.textMuted}
        value={noteDraft ?? workout.note ?? ''}
        onChangeText={setNoteDraft}
        onBlur={() => {
          // El borrador se queda: así el texto no parpadea mientras la base se vuelve a leer.
          if (noteDraft !== null) void saveNote(noteDraft);
        }}
        returnKeyType="done"
        style={[
          styles.note,
          { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      />

      <Button title="Terminar sesión" icon="flag" onPress={() => void finish()} />
      <Button title="Descartar sesión" variant="danger" onPress={() => void discard()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: {
    minHeight: touchTarget,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.body,
  },
});
