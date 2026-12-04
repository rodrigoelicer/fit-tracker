import { SymbolView, type AndroidSymbol } from 'expo-symbols';
import type { StyleProp, ViewStyle } from 'react-native';

import { type ColorName, useTheme } from '@/constants/theme';

export type IconName = AndroidSymbol;

export interface IconProps {
  /** Nombre de Material Symbols (https://fonts.google.com/icons), por ejemplo "add" o "timer". */
  name: IconName;
  size?: number;
  color?: ColorName;
  style?: StyleProp<ViewStyle>;
}

export function Icon({ name, size = 24, color = 'text', style }: IconProps) {
  const { colors } = useTheme();
  return (
    <SymbolView
      name={{ android: name, web: name }}
      size={size}
      tintColor={colors[color]}
      style={style}
    />
  );
}

/**
 * La flecha de "abre otra pantalla". La llevan, a la derecha, todas las filas, tarjetas y botones
 * que llevan a otra vista (una sesión, un ejercicio, un ajuste), para que se sepa qué se puede
 * abrir antes de tocarlo.
 */
export function OpenArrow({ color = 'textMuted', size = 24 }: { color?: ColorName; size?: number }) {
  return <Icon name="chevron_right" size={size} color={color} />;
}
