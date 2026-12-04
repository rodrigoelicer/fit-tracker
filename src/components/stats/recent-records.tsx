import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { OpenArrow } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget } from '@/constants/theme';
import { useQuery } from '@/db/hooks';
import {
  formatRecordValue,
  listRecordEvents,
  recordLabel,
  type RecordEvent,
} from '@/db/records';
import { formatDayShort } from '@/domain/dates';

export interface RecentRecordsProps {
  limit?: number;
}

function Row({ event, onPress }: { event: RecordEvent; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${event.exerciseName}, ${recordLabel(event.metric)}, ${formatRecordValue(event.metric, event.value)}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.main}>
        <Txt variant="body">{event.exerciseName}</Txt>
        <Txt variant="caption" color="textSecondary">
          {`${recordLabel(event.metric)} · ${formatDayShort(event.date)}`}
        </Txt>
      </View>
      <View style={styles.values}>
        <Txt variant="bodyStrong" color="positive" tabular>
          {formatRecordValue(event.metric, event.value)}
        </Txt>
        <Txt variant="caption" color="textMuted" tabular>
          {`prev ${formatRecordValue(event.metric, event.previous)}`}
        </Txt>
      </View>
      <OpenArrow />
    </Pressable>
  );
}

/** Últimos récords personales, del más nuevo al más antiguo. No muestra nada si no hay ninguno. */
export function RecentRecords({ limit = 5 }: RecentRecordsProps) {
  const router = useRouter();
  const { data: events } = useQuery((db) => listRecordEvents(db));
  if (!events || events.length === 0) return null;

  const recent = events.slice(-limit).reverse();
  return (
    <Card>
      <Txt variant="heading">Recent records</Txt>
      {recent.map((event) => (
        <Row
          key={`${event.workoutId}:${event.exerciseId}:${event.metric}`}
          event={event}
          onPress={() =>
            router.push({ pathname: '/exercise/[id]', params: { id: String(event.exerciseId) } })
          }
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  pressed: { opacity: 0.7 },
  main: { flex: 1 },
  values: { alignItems: 'flex-end' },
});
