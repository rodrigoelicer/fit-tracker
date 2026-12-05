import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { type ColorName, radius, spacing, touchTarget, useTheme } from '@/constants/theme';

import { Icon, OpenArrow, type IconName } from './icon';
import { Txt } from './txt';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  /** `lg` para la acción principal de la pantalla (por ejemplo "Hecho"). */
  size?: 'md' | 'lg';
  icon?: IconName;
  /** El botón solo lleva a otra pantalla: termina con la flecha de abrir. */
  opens?: boolean;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  opens,
  disabled,
  loading,
  style,
}: ButtonProps) {
  const { colors } = useTheme();

  const background: Record<ButtonVariant, string> = {
    primary: colors.primary,
    secondary: colors.surfaceAlt,
    ghost: 'transparent',
    danger: 'transparent',
  };
  const foreground: Record<ButtonVariant, ColorName> = {
    primary: 'onPrimary',
    secondary: 'text',
    ghost: 'text',
    danger: 'danger',
  };
  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        size === 'lg' && styles.large,
        { backgroundColor: background[variant] },
        pressed && styles.pressed,
        inactive && styles.inactive,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={colors[foreground[variant]]} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={foreground[variant]} /> : null}
          <Txt variant="bodyStrong" color={foreground[variant]}>
            {title}
          </Txt>
          {opens ? <OpenArrow size={20} color={foreground[variant]} /> : null}
        </>
      )}
    </Pressable>
  );
}

export interface IconButtonProps {
  icon: IconName;
  onPress: () => void;
  /** Texto para lectores de pantalla. */
  label: string;
  color?: ColorName;
  /** Con fondo, para botones grandes como los +/- de un contador. */
  filled?: boolean;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  icon,
  onPress,
  label,
  color = 'text',
  filled,
  size = touchTarget,
  disabled,
  style,
}: IconButtonProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        { width: size, height: size },
        filled && { backgroundColor: colors.surfaceAlt },
        pressed && styles.pressed,
        disabled && styles.inactive,
        style,
      ]}>
      <Icon name={icon} size={Math.round(size * 0.5)} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  large: {
    minHeight: 60,
    borderRadius: radius.lg,
  },
  iconButton: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  inactive: { opacity: 0.4 },
});
