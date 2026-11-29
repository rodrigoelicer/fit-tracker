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
