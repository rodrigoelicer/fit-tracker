import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';

import { Icon } from './icon';
import { Txt } from './txt';

export interface GroupRowProps {
  title: string;
  /** Lo que hay adentro, en pocas palabras ("12 workouts"). */
  caption: string;
  expanded: boolean;
  onPress: () => void;
  /** `secondary` para un grupo que va dentro de otro (un mes dentro de su año). */
  level?: 'primary' | 'secondary';
}

/** Encabezado de un grupo que se abre y se cierra al tocarlo. */
export function GroupRow({ title, caption, expanded, onPress, level = 'primary' }: GroupRowProps) {
  const { colors } = useTheme();
  const primary = level === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${title}, ${caption}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        primary
          ? [styles.primary, { backgroundColor: colors.surface }]
          : [styles.secondary, { borderColor: colors.border }],
        pressed && styles.pressed,
      ]}>
      <View style={styles.text}>
        <Txt variant={primary ? 'heading' : 'bodyStrong'}>{title}</Txt>
        <Txt variant="caption" color="textMuted">
          {caption}
        </Txt>
      </View>
      {/* Triángulo relleno, no la flecha delgada: esa queda solo para lo que abre otra pantalla. */}
      <Icon
        name={expanded ? 'arrow_drop_up' : 'arrow_drop_down'}
        size={32}
        color="textMuted"
        style={styles.toggle}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  primary: { minHeight: touchTarget + spacing.md },
  secondary: { minHeight: touchTarget, borderWidth: StyleSheet.hairlineWidth },
  text: { gap: 2 },
  // Más grande que la flecha de 24 de las tarjetas: se corre a la derecha para quedar en su misma columna.
  toggle: { marginRight: -spacing.xs },
  pressed: { opacity: 0.7 },
});
