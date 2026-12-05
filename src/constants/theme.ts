import { useColorScheme } from 'react-native';

/**
 * Tema visual de la app. Todo color, espacio y tamaño de letra sale de aquí; ninguna pantalla
 * escribe colores a mano.
 */
export const palette = {
  light: {
    background: '#F4F5F7',
    surface: '#FFFFFF',
    surfaceAlt: '#ECEEF2',
    border: '#DDE0E6',
    text: '#14161A',
    textSecondary: '#5A606B',
    textMuted: '#8A909C',
    accent: '#3D4EE6',
    accentSoft: '#E4E7FD',
    /** Tono más claro del acento, para la parte secundaria de una barra (reps con banda). */
    accentTint: '#A8AFF4',
    onAccent: '#FFFFFF',
    /** Cambio a favor (subió). */
    positive: '#16794C',
    /** Cambio en contra (bajó). */
    negative: '#C2410C',
    danger: '#C62828',
    /** Un color por tipo de entrenamiento (mapa de calor). Siempre acompañados de una leyenda. */
    catFuerza: '#3D4EE6',
    catCalistenia: '#0B8A6E',
    catCardio: '#D97706',
  },
  dark: {
    background: '#0E0F12',
    surface: '#1A1C21',
    surfaceAlt: '#24272E',
    border: '#31353D',
    text: '#F2F3F5',
    textSecondary: '#AEB4BF',
    textMuted: '#7C828D',
    accent: '#8C97FF',
    accentSoft: '#262B52',
    accentTint: '#535A90',
    onAccent: '#0E0F12',
    positive: '#4ADE80',
    negative: '#FB923C',
    danger: '#F87171',
    catFuerza: '#8C97FF',
    catCalistenia: '#34D399',
    catCardio: '#FBBF24',
  },
} as const;

export type ThemeColors = { [K in keyof typeof palette.light]: string };
export type ColorName = keyof ThemeColors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const fontSize = {
  caption: 12,
  label: 14,
  body: 16,
  heading: 20,
  title: 28,
  /** Números grandes: temporizador, valor de la serie actual. */
  display: 44,
} as const;

/** Alto mínimo de cualquier cosa que se toca: la app se usa con una mano entre series. */
export const touchTarget = 48;

export function useTheme(): { colors: ThemeColors; scheme: 'light' | 'dark' } {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { colors: palette[scheme], scheme };
}
