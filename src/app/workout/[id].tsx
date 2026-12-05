import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { RecordBadge } from '@/components/stats/record-badge';
import { setColumns } from '@/components/session/set-columns';
import { Button, IconButton } from '@/components/ui/button';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { OpenArrow } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { SetTableHeader, SetTableRow } from '@/components/ui/set-table';
import { Sheet, SheetAction } from '@/components/ui/sheet';
import { Txt } from '@/components/ui/txt';
import { spacing, useTheme } from '@/constants/theme';
import { useDb, useQuery, useWrite } from '@/db/hooks';
import { listRecordEvents } from '@/db/records';
import { deleteWorkout, getWorkoutDetail } from '@/db/repo';
import { getActiveWorkout, reopenWorkout, startWorkout } from '@/db/session';
import { formatDayAuto, formatDayLong } from '@/domain/dates';
import { formatDifficulty, formatPace } from '@/domain/format';

export default function WorkoutScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = Number(idParam);
  const router = useRouter();
  const db = useDb();
  const write = useWrite();
  const { colors } = useTheme();
  const [menu, setMenu] = useState(false);
  const { data: workout, loading } = useQuery((d) => getWorkoutDetail(d, id), [id]);
  const { data: records } = useQuery(
    async (d) => (await listRecordEvents(d)).filter((event) => event.workoutId === id),
    [id],
  );

  if (!workout) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Workout' }} />
        {loading ? null : <Txt color="textSecondary">Workout not found</Txt>}
      </Screen>
    );
  }

  /** true si hay otra sesión en curso (y avisa al usuario). */
  const blockedByActive = async (): Promise<boolean> => {
    const active = await getActiveWorkout(db);
    if (!active || active.id === workout.id) return false;
    notify(
      'A workout is already in progress',
      'Finish or discard it before repeating or editing another workout.',
    );
    return true;
  };

  const repeat = async () => {
    try {
      if (await blockedByActive()) return;
      await write((d) => startWorkout(d, { fromWorkoutId: workout.id }));
      router.replace('/session');
    } catch (error) {
      notify("Couldn't start the workout", error instanceof Error ? error.message : undefined);
    }
  };

  const edit = async () => {
    try {
      if (await blockedByActive()) return;
      await write((d) => reopenWorkout(d, workout.id));
      router.replace('/session');
    } catch (error) {
      notify("Couldn't open the workout", error instanceof Error ? error.message : undefined);
    }
  };

  const remove = async () => {
    const ok = await confirmAsync({
      title: 'Delete this workout?',
      message: `The workout from ${formatDayLong(workout.date)} and all its sets will be deleted.`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await write((d) => deleteWorkout(d, workout.id));
      router.back();
    } catch (error) {
      notify("Couldn't delete the workout", error instanceof Error ? error.message : undefined);
    }
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: formatDayAuto(workout.date),
          headerRight: () => (
            <IconButton icon="more_vert" label="More actions" onPress={() => setMenu(true)} />
          ),
        }}
      />
      {/* La fecha ya está en la barra superior: aquí solo el título, si la sesión lo tiene. */}
      {workout.title ? <Txt color="textSecondary">{workout.title}</Txt> : null}

      <View>
        {workout.exercises.map((item) => {
          const done = item.sets.filter((set) => set.done);
          const record = records?.find((event) => event.exerciseId === item.exerciseId);
          const columns = setColumns(item.exercise, done);
          // Ritmo de todo el ejercicio: segundos totales entre km totales de las series que traen ambos.
          const paced =
            item.exercise.kind === 'cardio'
              ? done.filter((set) => (set.distanceKm ?? 0) > 0 && (set.durationS ?? 0) > 0)
              : [];
          const km = paced.reduce((total, set) => total + (set.distanceKm as number), 0);
          const seconds = paced.reduce((total, set) => total + (set.durationS as number), 0);
          return (
            <View key={item.id} style={[styles.exercise, { borderBottomColor: colors.border }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.exercise.name}, open exercise`}
                onPress={() =>
                  router.push({ pathname: '/exercise/[id]', params: { id: String(item.exerciseId) } })
                }
                style={({ pressed }) => [styles.exerciseHeader, pressed && styles.pressed]}>
                <Txt variant="bodyStrong" numberOfLines={1} style={styles.exerciseName}>
                  {item.exercise.name}
                  {item.label ? (
                    <Txt variant="label" color="textMuted">{`  ${item.label}`}</Txt>
                  ) : null}
                </Txt>
                {record ? <RecordBadge metric={record.metric} /> : null}
                <OpenArrow />
              </Pressable>
              {item.difficulty !== null ? (
                <Txt variant="caption" color="textSecondary" tabular>
                  {formatDifficulty(item.difficulty)}
                </Txt>
              ) : null}
              {done.length === 0 ? (
                <Txt variant="label" color="textMuted">
                  No sets
                </Txt>
              ) : (
                <View>
                  <SetTableHeader columns={columns} />
                  {done.map((set, index) => (
                    <SetTableRow key={set.id} number={index + 1} set={set} columns={columns} done />
                  ))}
                </View>
              )}
              {km > 0 ? (
                <Txt variant="caption" color="textMuted" tabular>
                  {`Pace ${formatPace(seconds / km)}`}
                </Txt>
              ) : null}
            </View>
          );
        })}
      </View>

      {workout.note ? (
        <View style={styles.note}>
          <Txt variant="caption" color="textMuted">
            Note
          </Txt>
          <Txt>{workout.note}</Txt>
        </View>
      ) : null}

      <Button title="Repeat this workout" icon="restore" onPress={repeat} />

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <SheetAction
          title="Edit"
          icon="edit"
          onPress={() => {
            setMenu(false);
            void edit();
          }}
        />
        <SheetAction
          title="Delete"
          icon="delete"
          destructive
          onPress={() => {
            setMenu(false);
            void remove();
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  exercise: {
    gap: spacing.xs,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
  },
  exerciseName: { flex: 1 },
  pressed: { opacity: 0.6 },
  note: { gap: spacing.xs },
});
