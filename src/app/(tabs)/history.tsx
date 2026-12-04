import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { DayNoteRow } from '@/components/history/day-note-row';
import { groupHistory, historyRows } from '@/components/history/group-history';
import { WorkoutCard } from '@/components/history/workout-card';
import { Button } from '@/components/ui/button';
import { confirmAsync } from '@/components/ui/dialog';
import { GroupRow } from '@/components/ui/group-row';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import { listRecordEvents, type RecordEvent, type RecordMetric } from '@/db/records';
import { deleteDayNote, listDayNotes, listWorkoutDetails } from '@/db/repo';
import { useQuery, useWrite } from '@/db/hooks';
import type { DayNote } from '@/db/types';

/** Récords por sesión y, dentro de cada una, por ejercicio (si hay dos, queda el primero). */
function groupRecords(events: RecordEvent[]): Map<number, Map<number, RecordMetric>> {
  const byWorkout = new Map<number, Map<number, RecordMetric>>();
  for (const event of events) {
    const byExercise = byWorkout.get(event.workoutId) ?? new Map<number, RecordMetric>();
    if (!byExercise.has(event.exerciseId)) byExercise.set(event.exerciseId, event.metric);
    byWorkout.set(event.workoutId, byExercise);
  }
  return byWorkout;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export default function HistoryScreen() {
  const router = useRouter();
  const write = useWrite();
  // Claves de lo abierto: años ('2026') y meses ('2026-11'). Todo parte cerrado: con varios años
  // de historial la lista completa es larga.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const { data } = useQuery(async (db) => ({
    workouts: await listWorkoutDetails(db, { finishedOnly: true }),
    notes: await listDayNotes(db),
    records: await listRecordEvents(db),
  }));

  const years = data ? groupHistory(data.workouts, data.notes) : [];
  const rows = historyRows(years, expanded);

  const toggle = (key: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const recordsByWorkout = groupRecords(data?.records ?? []);

  const removeNote = async (note: DayNote) => {
    const ok = await confirmAsync({
      title: 'Delete this note?',
      message: note.text,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (ok) await write((db) => deleteDayNote(db, note.id));
  };

  return (
    <Screen title="History" scroll={false}>
      {data && years.length === 0 ? (
        <View style={styles.empty}>
          <Txt variant="heading" center>
            No workouts yet
          </Txt>
          <Txt color="textSecondary" center>
            Finish a workout or bring in your history from a file.
          </Txt>
          <Button
            title="Import from a file"
            icon="upload_file"
            opens
            onPress={() => router.push('/settings/import-file')}
          />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          contentContainerStyle={styles.list}
          renderItem={({ item: row }) => {
            if (row.type === 'year') {
              return (
                <View style={styles.group}>
                  <GroupRow
                    title={row.group.year}
                    caption={plural(row.group.workouts, 'workout', 'workouts')}
                    expanded={row.expanded}
                    onPress={() => toggle(row.group.year)}
                  />
                </View>
              );
            }
            if (row.type === 'month') {
              return (
                <View style={styles.group}>
                  <GroupRow
                    level="secondary"
                    title={row.month.title}
                    caption={plural(row.month.workouts, 'workout', 'workouts')}
                    expanded={row.expanded}
                    onPress={() => toggle(row.month.key)}
                  />
                </View>
              );
            }
            return (
              <View style={styles.item}>
                {row.type === 'workout' ? (
                  <WorkoutCard
                    workout={row.workout}
                    records={recordsByWorkout.get(row.workout.id)}
                    onPress={() =>
                      router.push({
                        pathname: '/workout/[id]',
                        params: { id: String(row.workout.id) },
                      })
                    }
                  />
                ) : (
                  <DayNoteRow note={row.note} onDelete={() => removeNote(row.note)} />
                )}
              </View>
            );
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.xxl * 3 },
  group: { marginBottom: spacing.sm },
  item: { marginBottom: spacing.sm },
  empty: { flex: 1, justifyContent: 'center', gap: spacing.lg, paddingBottom: spacing.xxl * 2 },
});
