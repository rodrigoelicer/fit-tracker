import { StyleSheet, Text, type TextProps } from 'react-native';

import { type ColorName, fontSize, useTheme } from '@/constants/theme';

export type TxtVariant = 'title' | 'heading' | 'body' | 'bodyStrong' | 'label' | 'caption' | 'display';

export interface TxtProps extends TextProps {
  variant?: TxtVariant;
  color?: ColorName;
  /** Cifras de ancho fijo, para números que cambian (temporizador, tablas). */
  tabular?: boolean;
  center?: boolean;
}

/** Texto de la app. Usar siempre este componente en vez de `Text`. */
export function Txt({
  variant = 'body',
  color = 'text',
  tabular,
  center,
  style,
  ...rest
}: TxtProps) {
  const { colors } = useTheme();
  return (
    <Text
      style={[
        { color: colors[color] },
        styles[variant],
        tabular && styles.tabular,
        center && styles.center,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.title, lineHeight: 34, fontWeight: '700' },
  heading: { fontSize: fontSize.heading, lineHeight: 26, fontWeight: '700' },
  body: { fontSize: fontSize.body, lineHeight: 22, fontWeight: '400' },
  bodyStrong: { fontSize: fontSize.body, lineHeight: 22, fontWeight: '600' },
  label: { fontSize: fontSize.label, lineHeight: 20, fontWeight: '500' },
  caption: { fontSize: fontSize.caption, lineHeight: 18, fontWeight: '500' },
  display: { fontSize: fontSize.display, lineHeight: 46, fontWeight: '700', letterSpacing: -0.5 },
  tabular: { fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
});
