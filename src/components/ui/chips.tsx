import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/constants/theme';

import { Txt } from './txt';

export interface ChipsProps<T extends string> {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  /** Para lectores de pantalla: qué se elige ("Period", "Sort by"). */
  label?: string;
}

/** Una opción entre pocas, como botones redondeados en fila (periodo de un gráfico, orden de una lista). */
export function Chips<T extends string>({ options, value, onChange, label }: ChipsProps<T>) {
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessibilityLabel={label}>
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityLabel={label ? `${label}: ${option.label}` : option.label}
            accessibilityState={{ selected: active }}
            hitSlop={6}
            onPress={() => onChange(option.key)}
            style={[
              styles.chip,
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
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
