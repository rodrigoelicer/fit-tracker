import { Pressable, StyleSheet, View } from 'react-native';

import { RecordBadge } from '@/components/stats/record-badge';
import { OpenArrow } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
import type { RecordMetric } from '@/db/records';
import type { WorkoutDetail } from '@/db/types';
import { formatDayShort } from '@/domain/dates';
import { formatDistance, formatDuration } from '@/domain/format';

/** Fila de una sesión terminada en el historial. Solo cuentan las series hechas. */
export interface WorkoutRowProps {
  workout: WorkoutDetail;
  /** Récords conseguidos en esta sesión, por id de ejercicio. */
  records?: Map<number, RecordMetric>;
  onPress: () => void;
}

/**
 * Segunda línea de la fila: si todo fue cardio, lo que importa es la distancia (o el tiempo, si no
 * hay distancia); en el resto, cuántas series se hicieron.
 */
export function workoutSummary(workout: WorkoutDetail): string {
  const worked = workout.exercises
    .map((item) => ({ item, done: item.sets.filter((set) => set.done) }))
    .filter(({ done }) => done.length > 0);
  const allCardio = worked.length > 0 && worked.every(({ item }) => item.exercise.kind === 'cardio');
  if (allCardio) {
    const sets = worked.flatMap(({ done }) => done);
    const km = sets.reduce((total, set) => total + (set.distanceKm ?? 0), 0);
    if (km > 0) return formatDistance(km);
    const seconds = sets.reduce((total, set) => total + (set.durationS ?? 0), 0);
    if (seconds > 0) return formatDuration(seconds);
  }
  const count = worked.reduce((total, { done }) => total + done.length, 0);
  return `${count} ${count === 1 ? 'set' : 'sets'}`;
}

export function WorkoutRow({ workout, records, onPress }: WorkoutRowProps) {
  const { colors } = useTheme();
  const names = workout.exercises.map((item) => item.exercise.name).join(', ');
  const title = workout.title ?? names;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.border },
        pressed && styles.pressed,
      ]}>
      <View style={styles.date}>
        <Txt variant="caption" color="textMuted">
          {formatDayShort(workout.date).split(' ')[0].toUpperCase()}
        </Txt>
        <Txt variant="heading" tabular>
          {Number(workout.date.slice(8, 10))}
        </Txt>
      </View>
      <View style={styles.text}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {title}
        </Txt>
        <View style={styles.meta}>
          <Txt variant="caption" color="textMuted" tabular>
            {workoutSummary(workout)}
          </Txt>
          {records && records.size > 0 ? <RecordBadge metric={[...records.values()][0]} /> : null}
        </View>
      </View>
      <OpenArrow />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touchTarget + 12,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  // Ancho fijo para que los títulos de todas las filas empiecen en la misma columna.
  date: { width: 40, alignItems: 'center' },
  text: { flex: 1, gap: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pressed: { opacity: 0.6 },
});
