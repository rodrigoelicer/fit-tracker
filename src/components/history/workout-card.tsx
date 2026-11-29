import { StyleSheet, View } from 'react-native';

import { RecordBadge } from '@/components/stats/record-badge';
import { Card } from '@/components/ui/card';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import type { RecordMetric } from '@/db/records';
import type { WorkoutDetail } from '@/db/types';
import { formatDayShort } from '@/domain/dates';
import { summarizeSets } from '@/domain/format';

/** Tarjeta de una sesión terminada en el historial. Solo cuentan las series hechas. */
export interface WorkoutCardProps {
  workout: WorkoutDetail;
  /** Récords conseguidos en esta sesión, por id de ejercicio. */
  records?: Map<number, RecordMetric>;
  onPress: () => void;
}

export function WorkoutCard({ workout, records, onPress }: WorkoutCardProps) {
  return (
    <Card onPress={onPress}>
      <View style={styles.titleRow}>
        <Txt variant="bodyStrong">{formatDayShort(workout.date)}</Txt>
        {workout.title ? (
          <Txt variant="label" color="textSecondary" style={styles.title} numberOfLines={1}>
            {workout.title}
          </Txt>
        ) : null}
      </View>
      {workout.exercises.map((item) => {
        const done = item.sets.filter((set) => set.done);
        if (done.length === 0) return null;
        const summary = summarizeSets(done, item.exercise);
        const record = records?.get(item.exerciseId);
        return (
          <View key={item.id} style={styles.exercise}>
            <View style={styles.nameRow}>
              <Txt variant="body" style={styles.name}>
                {item.label ?? item.exercise.name}
                {item.label ? (
                  <Txt variant="body" color="textMuted">{`  ${item.exercise.name}`}</Txt>
                ) : null}
              </Txt>
              {record ? <RecordBadge metric={record} compact /> : null}
            </View>
            {summary ? (
              <Txt variant="label" color="textSecondary" tabular style={styles.summary}>
                {summary}
              </Txt>
            ) : null}
          </View>
        );
      })}
      {workout.note ? (
        <Txt variant="label" color="textMuted">
          {workout.note}
        </Txt>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  title: { flexShrink: 1 },
  // Una línea por ejercicio, como en las notas: nombre a la izquierda y series a la derecha.
  // Si las series no caben (varios bloques de peso, listas largas), bajan a la línea siguiente.
  exercise: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: spacing.md,
    rowGap: 2,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  name: { flexShrink: 1 },
  summary: { flexShrink: 1, textAlign: 'right' },
});
