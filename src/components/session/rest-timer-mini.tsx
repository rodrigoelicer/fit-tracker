import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { OpenArrow } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
import { formatClock } from '@/domain/format';
import { useRestTimer } from '@/services/rest-timer';

/**
 * El descanso en curso, en chico, para las pantallas que no son la sesión (las pestañas, un
 * ejercicio, el historial): así no se pierde de vista al navegar. Tocarla vuelve a la sesión, que
 * nunca queda abajo en la pila de esas pantallas (la sesión solo abre "Add exercise", donde esta
 * barra no se muestra). La pone `Screen` en su barra de abajo.
 */
export function RestTimerMini() {
  const router = useRouter();
  const { state, remainingSeconds } = useRestTimer();
  // `router.push` apila otra pantalla en cada toque: un doble toque abriría dos sesiones.
  const opening = useRef(false);
  useFocusEffect(
    useCallback(() => {
      opening.current = false;
    }, []),
  );

  if (!state) return null;

  const fraction = state.totalSeconds > 0 ? Math.min(1, remainingSeconds / state.totalSeconds) : 0;
  const clock = formatClock(remainingSeconds);
  const open = () => {
    if (opening.current) return;
    opening.current = true;
    router.push('/session');
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Rest, ${clock} left${state.exerciseName ? `, ${state.exerciseName}` : ''}. Open workout`}
      onPress={open}
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}>
      <RestProgressLine fraction={fraction} />
      <View style={styles.row}>
        <Txt variant="heading" tabular score>
          {clock}
        </Txt>
        <Txt variant="label" color="textSecondary" numberOfLines={1} style={styles.label}>
          {state.exerciseName ? `Rest · ${state.exerciseName}` : 'Rest'}
        </Txt>
        <OpenArrow />
      </View>
    </Pressable>
  );
}

/**
 * Lo que queda del descanso, como línea a todo el ancho en el borde de arriba de la barra (la de la
 * sesión y la chica). `fraction` va de 1 (recién empieza) a 0.
 */
export function RestProgressLine({ fraction }: { fraction: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.track, { backgroundColor: colors.border }]}>
      <View
        style={[styles.fill, { backgroundColor: colors.accent, width: `${Math.round(fraction * 100)}%` }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // La barra de abajo de `Screen` tiene relleno: la línea de progreso lo cruza de borde a borde.
  container: { marginHorizontal: -spacing.lg, marginTop: -spacing.md },
  pressed: { opacity: 0.7 },
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  label: { flex: 1 },
  track: { height: 3 },
  fill: { height: '100%' },
});
