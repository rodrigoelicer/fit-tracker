import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { DayNoteRow } from '@/components/history/day-note-row';
import { groupHistory, historyRows, historyYears } from '@/components/history/group-history';
import { WorkoutRow } from '@/components/history/workout-card';
import { Button } from '@/components/ui/button';
import { confirmAsync } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Sheet, SheetAction } from '@/components/ui/sheet';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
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
  const { colors } = useTheme();
  // Un año a la vez, completo. null = el más reciente (el que haya cuando lleguen los datos).
  const [pickedYear, setPickedYear] = useState<string | null>(null);
  const [yearSheet, setYearSheet] = useState(false);
  const { data } = useQuery(async (db) => ({
    workouts: await listWorkoutDetails(db, { finishedOnly: true }),
    notes: await listDayNotes(db),
    records: await listRecordEvents(db),
  }));

  const years = data ? groupHistory(data.workouts, data.notes) : [];
  const yearList = historyYears(years);
  const shown = years.find((group) => group.year === pickedYear) ?? years[0];
  const rows = historyRows(shown);
  // Los encabezados de mes se quedan fijos arriba al desplazar.
  const headerIndices = rows.flatMap((row, index) => (row.type === 'month' ? [index] : []));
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
    <Screen
      title="History"
      scroll={false}
      titleRight={
        yearList.length > 1 && shown ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Year ${shown.year}, change`}
            onPress={() => setYearSheet(true)}
            style={({ pressed }) => [styles.yearButton, pressed && styles.pressed]}>
            <Txt variant="bodyStrong" tabular>
              {shown.year}
            </Txt>
            <Icon name="arrow_drop_down" size={24} color="textSecondary" />
          </Pressable>
        ) : undefined
      }>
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
          stickyHeaderIndices={headerIndices}
          // En Android la FlatList quita de la vista las filas fuera de pantalla; junto con los
          // encabezados fijos, eso hacía caer la app al abrirla (Fabric insertaba filas en un
          // contenedor vacío). Un año son unas decenas de filas: no hace falta recortarlas.
          removeClippedSubviews={false}
          renderItem={({ item: row }) => {
            if (row.type === 'month') {
              // Fondo opaco: el contenido que pasa por debajo no debe verse a través.
              return (
                <View
                  style={[
                    styles.monthHeader,
                    { backgroundColor: colors.background, borderBottomColor: colors.border },
                  ]}>
                  <Txt variant="label" color="textSecondary" style={styles.monthName}>
                    {row.month.title.split(' ')[0]}
                  </Txt>
                  <Txt variant="caption" color="textMuted" tabular>
                    {plural(row.month.workouts, 'workout', 'workouts')}
                  </Txt>
                </View>
              );
            }
            return row.type === 'workout' ? (
              <WorkoutRow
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
            );
          }}
        />
      )}
      <Sheet visible={yearSheet} onClose={() => setYearSheet(false)} title="Year">
        {yearList.map((item) => (
          <SheetAction
            key={item.year}
            title={`${item.year} · ${plural(item.workouts, 'workout', 'workouts')}`}
            icon={item.year === shown?.year ? 'check' : undefined}
            onPress={() => {
              setPickedYear(item.year);
              setYearSheet(false);
            }}
          />
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.xxl * 3 },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  monthName: { fontWeight: '600' },
  yearButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget,
    paddingLeft: spacing.md,
  },
  pressed: { opacity: 0.6 },
  empty: { flex: 1, justifyContent: 'center', gap: spacing.lg, paddingBottom: spacing.xxl * 2 },
});
