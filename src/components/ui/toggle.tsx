import { Switch } from 'react-native';

import { useTheme } from '@/constants/theme';

export interface ToggleProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  /** Para lectores de pantalla. */
  label: string;
}

/**
 * Interruptor con los colores de la app. El círculo nunca va del color de la superficie: en tema
 * oscuro no se veía.
 */
export function Toggle({ value, onValueChange, label }: ToggleProps) {
  const { colors } = useTheme();
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={onValueChange}
      trackColor={{ true: colors.accent, false: colors.surfaceAlt }}
      thumbColor={value ? colors.onAccent : colors.textSecondary}
    />
  );
}
