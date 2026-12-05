import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/txt';
import { radius, spacing, useTheme } from '@/constants/theme';

import { CHART_RANGES, type ChartRange } from './chart-range';

export interface RangePickerProps {
  value: ChartRange;
  onChange: (range: ChartRange) => void;
}

/** Los botones de periodo (3 months, 1 year, All) del gráfico de un ejercicio y del mapa de constancia. */
export function RangePicker({ value, onChange }: RangePickerProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.ranges}>
      {CHART_RANGES.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            hitSlop={6}
            onPress={() => onChange(option.key)}
            style={[
              styles.range,
              { borderColor: active ? colors.accent : colors.border },
              active && { backgroundColor: colors.accentSoft },
            ]}>
            <Txt variant="label" color={active ? 'accent' : 'textSecondary'}>
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  ranges: { flexDirection: 'row', gap: spacing.sm },
  range: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
