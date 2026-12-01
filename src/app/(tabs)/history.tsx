import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { DayNoteRow } from '@/components/history/day-note-row';
import { groupHistory, historyRows, type HistoryYear } from '@/components/history/group-history';
import { WorkoutCard } from '@/components/history/workout-card';
import { Button } from '@/components/ui/button';
import { confirmAsync } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';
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

/** Encabezado de un año: se toca para abrir o cerrar sus meses. */
function YearRow({ group, expanded, onPress }: { group: HistoryYear; expanded: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${group.year}, ${plural(group.workouts, 'workout', 'workouts')}`}
      onPress={onPress}
      style={({ pressed }) => [styles.year, { backgroundColor: colors.surface }, pressed && styles.pressed]}>
      <View style={styles.yearText}>
        <Txt variant="heading">{group.year}</Txt>
        <Txt variant="caption" color="textMuted">
          {`${plural(group.workouts, 'workout', 'workouts')} · ${plural(group.days, 'day', 'days')}`}
        </Txt>
      </View>
      <Icon name={expanded ? 'expand_less' : 'expand_more'} size={24} color="textMuted" />
    </Pressable>
  );
}

export default function HistoryScreen() {
  const router = useRouter();
  const write = useWrite();
  // Todos los años parten cerrados: con varios años de historial la lista completa es larga.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const { data } = useQuery(async (db) => ({
    workouts: await listWorkoutDetails(db, { finishedOnly: true }),
    notes: await listDayNotes(db),
    records: await listRecordEvents(db),
  }));

  const years = data ? groupHistory(data.workouts, data.notes) : [];
  const rows = historyRows(years, expanded);

  const toggle = (year: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(year)) next.add(year);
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
                <YearRow
                  group={row.group}
                  expanded={row.expanded}
                  onPress={() => toggle(row.group.year)}
                />
              );
            }
            if (row.type === 'month') {
              return (
                <View style={styles.monthHeader}>
                  <Txt variant="bodyStrong">{row.month.title}</Txt>
                  <Txt variant="caption" color="textMuted">
                    {plural(row.month.days, 'day', 'days')}
                  </Txt>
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
  year: {
    minHeight: touchTarget + spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
    borderRadius: radius.md,
  },
  yearText: { gap: 2 },
  pressed: { opacity: 0.7 },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  item: { marginBottom: spacing.sm },
  empty: { flex: 1, justifyContent: 'center', gap: spacing.lg, paddingBottom: spacing.xxl * 2 },
});
