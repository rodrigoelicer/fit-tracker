import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/txt';
import { radius, useTheme } from '@/constants/theme';
import { recordLabel, type RecordMetric } from '@/db/records';

export interface RecordBadgeProps {
  metric: RecordMetric;
}

/**
 * Marca chica de "esto fue un récord personal": "PR" sobre el color de la marca. Llena, no tenue:
 * es lo único que debería brillar en la pantalla.
 */
export function RecordBadge({ metric }: RecordBadgeProps) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`Record: ${recordLabel(metric)}`}
      style={[styles.badge, { backgroundColor: colors.accent }]}>
      <Txt variant="caption" color="onAccent" style={styles.text}>
        PR
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: radius.sm - 2, paddingHorizontal: 6, paddingVertical: 1 },
  text: { fontSize: 11, lineHeight: 15, fontWeight: '700' },
});
