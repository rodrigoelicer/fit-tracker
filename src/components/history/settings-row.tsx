import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Icon, OpenArrow, type IconName } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';

export interface SettingsRowProps {
  icon: IconName;
  title: string;
  description: string;
  onPress: () => void;
  busy?: boolean;
  /** Sin flecha: la fila hace algo en vez de abrir otra pantalla (exportar). */
  opens?: boolean;
}

/** Fila de ajustes: icono gris, título, descripción de una línea y, si abre algo, flecha. */
export function SettingsRow({ icon, title, description, onPress, busy, opens = true }: SettingsRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.border },
        pressed && styles.pressed,
      ]}>
      <Icon name={icon} size={24} color="textSecondary" />
      <View style={styles.text}>
        <Txt variant="bodyStrong">{title}</Txt>
        <Txt variant="caption" color="textMuted" numberOfLines={1}>
          {description}
        </Txt>
      </View>
      {busy ? <ActivityIndicator color={colors.textMuted} /> : opens ? <OpenArrow /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    minHeight: touchTarget + 12,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: 2 },
  pressed: { opacity: 0.7 },
});
