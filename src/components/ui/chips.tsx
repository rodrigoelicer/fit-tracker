import { Pressable, StyleSheet, View } from 'react-native';

import { spacing, useTheme } from '@/constants/theme';

import { Txt } from './txt';

export interface ChipsProps<T extends string> {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  /** Para lectores de pantalla: qué se elige ("Period", "Sort by"). */
  label?: string;
}

/**
 * Una opción entre pocas, como palabras en fila: la elegida en el color del texto y subrayada, el
 * resto en gris. Sin bordes ni fondos (periodo de un gráfico: "3M 1Y All").
 */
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
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
            onPress={() => onChange(option.key)}
            style={styles.chip}>
            <Txt
              variant="label"
              color={active ? 'text' : 'textMuted'}
              style={[styles.text, active && { borderBottomColor: colors.text }]}>
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  chip: { minHeight: 32, justifyContent: 'center' },
  text: { borderBottomWidth: 2, borderBottomColor: 'transparent', paddingBottom: 2, fontWeight: '600' },
});
