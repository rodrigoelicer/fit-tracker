import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';

export interface SettingsRowProps {
  icon: IconName;
  title: string;
  description: string;
  onPress: () => void;
  busy?: boolean;
}

/** Fila de ajustes: icono, título, descripción de una línea y flecha. */
export function SettingsRow({ icon, title, description, onPress, busy }: SettingsRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Icon name={icon} size={24} color="accent" />
      <View style={styles.text}>
        <Txt variant="bodyStrong">{title}</Txt>
        <Txt variant="label" color="textSecondary">
          {description}
        </Txt>
      </View>
      {busy ? (
        <ActivityIndicator color={colors.textMuted} />
      ) : (
        <Icon name="chevron_right" size={24} color="textMuted" />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    minHeight: touchTarget,
    paddingVertical: spacing.md,
  },
  text: { flex: 1, gap: 2 },
  pressed: { opacity: 0.7 },
});
