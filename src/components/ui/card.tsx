import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radius, spacing, useTheme } from '@/constants/theme';

export interface CardProps {
  children: React.ReactNode;
  /** Si se pasa, toda la tarjeta se puede tocar. */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Superficie con fondo, sin borde. Úsala poco: las pantallas agrupan con espacio y líneas finas, y
 * una superficie destaca solo lo que tiene que destacar.
 */
export function Card({ children, onPress, style }: CardProps) {
  const { colors } = useTheme();
  const base = [styles.card, { backgroundColor: colors.surface }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [base, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  pressed: { opacity: 0.7 },
});
