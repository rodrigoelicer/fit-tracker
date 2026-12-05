import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/txt';
import { radius, useTheme } from '@/constants/theme';
import { recordLabel, type RecordMetric } from '@/db/records';

export interface RecordBadgeProps {
  metric: RecordMetric;
}

/** Marca chica de "esto fue un récord personal": "PR" en el color de los datos. */
export function RecordBadge({ metric }: RecordBadgeProps) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`Record: ${recordLabel(metric)}`}
      style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
      <Txt variant="caption" color="accent" style={styles.text}>
        PR
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: radius.sm - 2, paddingHorizontal: 6, paddingVertical: 1 },
  text: { fontSize: 11, lineHeight: 15, fontWeight: '700' },
});
