import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';

import { Txt } from './txt';

export interface SegmentedProps<T extends string> {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}

/** Selector de una opción entre pocas, todas a la vista y del mismo ancho. */
export function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  const { colors } = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: colors.surfaceAlt }]}>
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.key)}
            style={[styles.segment, active && { backgroundColor: colors.surface }]}>
            <Txt variant="label" color={active ? 'text' : 'textSecondary'}>
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', borderRadius: radius.md, padding: spacing.xs },
  segment: {
    flex: 1,
    minHeight: touchTarget - 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
});
