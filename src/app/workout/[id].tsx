import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { RecordBadge } from '@/components/stats/record-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import { useDb, useQuery, useWrite } from '@/db/hooks';
import { listRecordEvents } from '@/db/records';
import { deleteWorkout, getWorkoutDetail } from '@/db/repo';
import { getActiveWorkout, reopenWorkout, startWorkout } from '@/db/session';
import { formatDayAuto, formatDayLong } from '@/domain/dates';
import { formatDifficulty, formatPace, formatSet } from '@/domain/format';

export default function WorkoutScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = Number(idParam);
  const router = useRouter();
  const db = useDb();
  const write = useWrite();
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
      <Stack.Screen options={{ title: formatDayAuto(workout.date) }} />
      <View style={styles.heading}>
        <Txt variant="heading">{formatDayLong(workout.date)}</Txt>
        {workout.title ? <Txt color="textSecondary">{workout.title}</Txt> : null}
      </View>

      {workout.exercises.map((item) => {
        const done = item.sets.filter((set) => set.done);
        const record = records?.find((event) => event.exerciseId === item.exerciseId);
        return (
          <Card key={item.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.exercise.name}, open exercise`}
              hitSlop={8}
              onPress={() =>
                router.push({ pathname: '/exercise/[id]', params: { id: String(item.exerciseId) } })
              }
              style={({ pressed }) => [styles.exerciseHeader, pressed && styles.pressed]}>
              <Txt variant="bodyStrong" style={styles.exerciseName}>
                {item.exercise.name}
                {item.label ? (
                  <Txt variant="body" color="textMuted">{`  ${item.label}`}</Txt>
                ) : null}
              </Txt>
              {record ? <RecordBadge metric={record.metric} /> : null}
              <Icon name="chevron_right" color="textMuted" />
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
              done.map((set, index) => {
                const showPace =
                  item.exercise.kind === 'cardio' &&
                  (set.distanceKm ?? 0) > 0 &&
                  (set.durationS ?? 0) > 0;
                return (
                  <View key={set.id} style={styles.setRow}>
                    <Txt variant="label" color="textMuted" tabular style={styles.setNumber}>
                      {index + 1}
                    </Txt>
                    <Txt tabular style={styles.setText}>
                      {formatSet(set, item.exercise)}
                    </Txt>
                    {showPace ? (
                      <Txt variant="label" color="textSecondary" tabular>
                        {formatPace((set.durationS as number) / (set.distanceKm as number))}
                      </Txt>
                    ) : null}
                  </View>
                );
              })
            )}
          </Card>
        );
      })}

      {workout.note ? (
        <Card>
          <Txt variant="label" color="textMuted">
            Note
          </Txt>
          <Txt>{workout.note}</Txt>
        </Card>
      ) : null}

      <View style={styles.actions}>
        <Button title="Repeat this workout" icon="restore" onPress={repeat} />
        <Button title="Edit" variant="secondary" icon="edit" onPress={edit} />
        <Button title="Delete" variant="danger" icon="delete" onPress={remove} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: spacing.xs },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  exerciseName: { flex: 1 },
  pressed: { opacity: 0.6 },
  setRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  setNumber: { width: 20 },
  setText: { flex: 1 },
  actions: { gap: spacing.sm },
});
