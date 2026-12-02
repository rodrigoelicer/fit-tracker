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
      <Icon name={expanded ? 'expand_less' : 'expand_more'} size={24} color="textMuted" />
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
  pressed: { opacity: 0.7 },
});
