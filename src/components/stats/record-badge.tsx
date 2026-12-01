import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import { recordLabel, type RecordMetric } from '@/db/records';

export interface RecordBadgeProps {
  metric: RecordMetric;
  /** Solo el ícono, sin el texto. */
  compact?: boolean;
}

/** Marca en línea de "esto fue un récord personal". */
export function RecordBadge({ metric, compact }: RecordBadgeProps) {
  return (
    <View
      accessible
      accessibilityLabel={`Record: ${recordLabel(metric)}`}
      style={styles.badge}>
      <Icon name="emoji_events" size={16} color="positive" />
      {compact ? null : (
        <Txt variant="caption" color="positive">
          Record
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
