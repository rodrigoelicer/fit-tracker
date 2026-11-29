import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { plural } from '@/components/session/session-logic';
import { Button } from '@/components/ui/button';
import { notify } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { fontSize, radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import type { Db } from '@/db/database';
import { useQuery, useWrite } from '@/db/hooks';
import { createExercise, getWorkoutDetail, type NewExercise } from '@/db/repo';
import { addExerciseToWorkout } from '@/db/session';
import { listExerciseSummaries, type ExerciseSummary } from '@/db/stats';
import { defaultRestSeconds, normalizeName } from '@/domain/catalog';
import { formatDayShort } from '@/domain/dates';

type NewExerciseType = Omit<NewExercise, 'name' | 'restSeconds'>;

const NEW_TYPES: { title: string; input: NewExerciseType }[] = [
  { title: 'Con peso', input: { kind: 'strength', category: 'fuerza', usesWeight: true } },
  { title: 'Peso corporal', input: { kind: 'strength', category: 'calistenia', usesWeight: false } },
  { title: 'Por tiempo', input: { kind: 'timed', category: 'calistenia' } },
  { title: 'Cardio', input: { kind: 'cardio', category: 'cardio' } },
];

async function loadPicker(db: Db, workoutId: number) {
  const summaries = await listExerciseSummaries(db);
  const workout = Number.isFinite(workoutId) ? await getWorkoutDetail(db, workoutId) : null;
  return { summaries, inWorkout: workout ? workout.exercises.map((entry) => entry.exerciseId) : [] };
}

function summaryCaption(summary: ExerciseSummary): string {
  if (!summary.lastDate) return 'Sin historial';
  return `${plural(summary.sessions, 'sesión', 'sesiones')} · última ${formatDayShort(summary.lastDate)}`;
}

/** Primera letra en mayúscula, como escribe los nombres en sus notas. */
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function ExercisePickerScreen() {
  const router = useRouter();
  const write = useWrite();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ workoutId: string }>();
  const workoutId = Number(params.workoutId);
  const { data } = useQuery((db) => loadPicker(db, workoutId), [workoutId]);

  const [query, setQuery] = useState('');
  const [choosingType, setChoosingType] = useState(false);
  // Evita agregar dos veces con un doble toque. Queda puesto mientras la pantalla se cierra: un toque
  // durante la animación agregaría el ejercicio otra vez, con sus series planificadas.
  const saving = useRef(false);

  const wanted = normalizeName(query);
  const newName = capitalize(query.trim().replace(/\s+/g, ' '));
  const summaries = data?.summaries ?? [];
  const filtered = wanted
    ? summaries.filter((summary) => normalizeName(summary.exercise.name).includes(wanted))
    : summaries;
  const exactMatch = summaries.some((summary) => normalizeName(summary.exercise.name) === wanted);
  const canCreate = wanted.length > 0 && !exactMatch;

  const run = async (action: (db: Db) => Promise<unknown>, failure: string) => {
    if (saving.current) return;
    saving.current = true;
    try {
      await write(action);
    } catch (error) {
      saving.current = false;
      notify(failure, error instanceof Error ? error.message : String(error));
      return;
    }
    router.back();
  };

  const add = (exerciseId: number) =>
    run((db) => addExerciseToWorkout(db, workoutId, exerciseId), 'No se pudo agregar el ejercicio');

  const create = (type: NewExerciseType) =>
    run(async (db) => {
      const exercise = await createExercise(db, {
        ...type,
        name: newName,
        restSeconds: defaultRestSeconds(type.kind),
      });
      await addExerciseToWorkout(db, workoutId, exercise.id);
    }, 'No se pudo crear el ejercicio');

  if (!Number.isFinite(workoutId)) {
    return (
      <Screen>
        <Txt color="textSecondary">No hay una sesión a la que agregar ejercicios.</Txt>
      </Screen>
    );
  }

  return (
    <Screen>
      <TextInput
        autoFocus
        accessibilityLabel="Buscar ejercicio"
        placeholder="Buscar o crear ejercicio"
        placeholderTextColor={colors.textMuted}
        value={query}
        onChangeText={(text) => {
          setQuery(text);
          setChoosingType(false);
        }}
        autoCorrect={false}
        returnKeyType="search"
        style={[
          styles.search,
          { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      />

      {data ? (
        <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {filtered.map((summary, index) => {
            const already = data.inWorkout.includes(summary.exercise.id);
            return (
              <Pressable
                key={summary.exercise.id}
                accessibilityRole="button"
                accessibilityState={{ disabled: already }}
                disabled={already}
                onPress={() => void add(summary.exercise.id)}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
                  pressed && styles.pressed,
                  already && styles.disabled,
                ]}>
                <View style={styles.flex}>
                  <Txt variant="bodyStrong">{summary.exercise.name}</Txt>
                  <Txt variant="caption" color="textSecondary">
                    {already ? 'Ya está en la sesión' : summaryCaption(summary)}
                  </Txt>
                </View>
                {already ? <Icon name="check" size={20} color="textMuted" /> : null}
              </Pressable>
            );
          })}

          {canCreate ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setChoosingType((open) => !open)}
              style={({ pressed }) => [
                styles.row,
                filtered.length > 0 && {
                  borderTopColor: colors.border,
                  borderTopWidth: StyleSheet.hairlineWidth,
                },
                pressed && styles.pressed,
              ]}>
              <Icon name="add" size={22} color="accent" />
              <Txt variant="bodyStrong" color="accent" style={styles.flex}>
                Crear «{newName}»
              </Txt>
            </Pressable>
          ) : null}

          {canCreate && choosingType ? (
            <View style={styles.types}>
              <Txt variant="caption" color="textSecondary">
                ¿Cómo se anota?
              </Txt>
              {NEW_TYPES.map((type) => (
                <Button
                  key={type.title}
                  title={type.title}
                  variant="secondary"
                  onPress={() => void create(type.input)}
                />
              ))}
            </View>
          ) : null}

          {filtered.length === 0 && !canCreate ? (
            <View style={styles.row}>
              <Txt color="textSecondary">No hay ejercicios todavía.</Txt>
            </View>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: {
    minHeight: touchTarget,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.body,
  },
  list: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  types: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
});
