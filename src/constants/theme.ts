import { useColorScheme } from 'react-native';

/**
 * Tema visual de la app. Todo color, espacio y tamaño de letra sale de aquí; ninguna pantalla
 * escribe colores a mano.
 */
export const palette = {
  light: {
    background: '#FFFFFF',
    surface: '#F4F4F5',
    surfaceAlt: '#EAEAED',
    border: '#E4E4E7',
    text: '#0A0A0B',
    textSecondary: '#52525B',
    textMuted: '#82828B',
    /** Solo para datos: gráficos, la serie en curso, récords. La interfaz va en grises. */
    accent: '#D9480F',
    accentSoft: '#FDEBE1',
    /** Tono más claro del acento, para la parte secundaria de una barra (reps con banda). */
    accentTint: '#F2A57F',
    onAccent: '#FFFFFF',
    /** Botón principal de la pantalla: negro en claro, blanco en oscuro. */
    primary: '#0A0A0B',
    onPrimary: '#FFFFFF',
    /** Cambio a favor (subió). */
    positive: '#16794C',
    /** Errores de un formulario: rojo, no el naranja de los datos. */
    negative: '#C62828',
    danger: '#C62828',
    /** Un color por tipo de entrenamiento (mapa de calor). Siempre acompañados de una leyenda. */
    catFuerza: '#D9480F',
    catCalistenia: '#0B8A6E',
    catCardio: '#D97706',
  },
  dark: {
    background: '#0A0A0B',
    surface: '#17171A',
    surfaceAlt: '#232327',
    border: '#27272B',
    text: '#F4F4F5',
    textSecondary: '#A1A1AA',
    textMuted: '#71717A',
    accent: '#FF7A3D',
    accentSoft: '#3A1E12',
    accentTint: '#8A4426',
    onAccent: '#0A0A0B',
    primary: '#F4F4F5',
    onPrimary: '#0A0A0B',
    positive: '#4ADE80',
    negative: '#F87171',
    danger: '#F87171',
    catFuerza: '#FF7A3D',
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
  caption: 13,
  label: 14,
  body: 16,
  heading: 20,
  title: 28,
  /** Números grandes: temporizador, valor de la serie actual. */
  display: 40,
} as const;

/**
 * Fuente de los números grandes (reloj del descanso, contadores, la marca de un ejercicio, la tabla
 * del mes): condensada, como un tablero de gimnasio. Se carga en el layout raíz.
 */
export const numberFont = 'BarlowCondensed_600SemiBold';
/** A igual tamaño la condensada se ve más chica: los números con ella van un poco más grandes. */
export const NUMBER_FONT_SCALE = 1.15;

/** Alto mínimo de cualquier cosa que se toca: la app se usa con una mano entre series. */
export const touchTarget = 48;

export function useTheme(): { colors: ThemeColors; scheme: 'light' | 'dark' } {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { colors: palette[scheme], scheme };
}
