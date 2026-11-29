import { useRouter } from 'expo-router';
import { SectionList, StyleSheet, View } from 'react-native';

import { DayNoteRow } from '@/components/history/day-note-row';
import { WorkoutCard } from '@/components/history/workout-card';
import { Button } from '@/components/ui/button';
import { confirmAsync } from '@/components/ui/dialog';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import { listRecordEvents, type RecordEvent, type RecordMetric } from '@/db/records';
import { deleteDayNote, listDayNotes, listWorkoutDetails } from '@/db/repo';
import { useQuery, useWrite } from '@/db/hooks';
import type { DayNote, WorkoutDetail } from '@/db/types';
import { formatMonthYear, monthKey } from '@/domain/dates';

type Item =
  | { type: 'workout'; key: string; date: string; workout: WorkoutDetail }
  | { type: 'note'; key: string; date: string; note: DayNote };

interface Section {
  title: string;
  days: number;
  data: Item[];
}

/** Junta sesiones y notas por fecha (más nuevas primero) y las agrupa por mes. */
function buildSections(workouts: WorkoutDetail[], notes: DayNote[]): Section[] {
  const items: Item[] = [
    ...workouts.map((workout): Item => ({
      type: 'workout',
      key: `w${workout.id}`,
      date: workout.date,
      workout,
    })),
    ...notes.map((note): Item => ({ type: 'note', key: `n${note.id}`, date: note.date, note })),
  ];
  // Orden estable: a igual fecha, las sesiones quedan antes que las notas.
  items.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));

  const sections: Section[] = [];
  const dates = new Set<string>();
  for (const item of items) {
    let section = sections[sections.length - 1];
    if (!section || monthKey(section.data[0].date) !== monthKey(item.date)) {
      section = { title: formatMonthYear(item.date), days: 0, data: [] };
      sections.push(section);
    }
    section.data.push(item);
    if (!dates.has(item.date)) {
      dates.add(item.date);
      section.days += 1;
    }
  }
  return sections;
}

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

export default function HistoryScreen() {
  const router = useRouter();
  const write = useWrite();
  const { data } = useQuery(async (db) => ({
    workouts: await listWorkoutDetails(db, { finishedOnly: true }),
    notes: await listDayNotes(db),
    records: await listRecordEvents(db),
  }));

  const sections = data ? buildSections(data.workouts, data.notes) : [];
  const recordsByWorkout = groupRecords(data?.records ?? []);

  const removeNote = async (note: DayNote) => {
    const ok = await confirmAsync({
      title: '¿Borrar esta nota?',
      message: note.text,
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (ok) await write((db) => deleteDayNote(db, note.id));
  };

  return (
    <Screen title="Historial" scroll={false}>
      {data && sections.length === 0 ? (
        <View style={styles.empty}>
          <Txt variant="heading" center>
            Todavía no hay sesiones
          </Txt>
          <Txt color="textSecondary" center>
            Termina una sesión o trae tu historial desde tus notas.
          </Txt>
          <Button
            title="Importar desde mis notas"
            icon="content_paste"
            onPress={() => router.push('/settings/import-notes')}
          />
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.key}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.list}
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <Txt variant="heading">{section.title}</Txt>
              <Txt variant="caption" color="textMuted">
                {section.days === 1 ? '1 día' : `${section.days} días`}
              </Txt>
            </View>
          )}
          renderItem={({ item }) => (
            <View style={styles.item}>
              {item.type === 'workout' ? (
                <WorkoutCard
                  workout={item.workout}
                  records={recordsByWorkout.get(item.workout.id)}
                  onPress={() =>
                    router.push({
                      pathname: '/workout/[id]',
                      params: { id: String(item.workout.id) },
                    })
                  }
                />
              ) : (
                <DayNoteRow note={item.note} onDelete={() => removeNote(item.note)} />
              )}
            </View>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.xxl * 3 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  item: { marginBottom: spacing.sm },
  empty: { flex: 1, justifyContent: 'center', gap: spacing.lg, paddingBottom: spacing.xxl * 2 },
});
