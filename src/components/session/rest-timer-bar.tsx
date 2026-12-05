import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/ui/button';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import { useDb } from '@/db/hooks';
import { formatClock } from '@/domain/format';
import { adjustRestTimer, stopRestTimer, useRestTimer } from '@/services/rest-timer';

import { RestProgressLine } from './rest-timer-mini';

export interface RestTimerBarProps {
  /** true un momento después de confirmar una serie: ignora toques sueltos de un doble toque. */
  inert?: boolean;
}

/** Alto de los botones chicos de la barra; con el margen de toque llegan a 48. */
const PILL_HEIGHT = 36;

/**
 * Barra fija del descanso, en una sola fila: reloj, ejercicio, −30, +30 y saltar. La línea de
 * progreso es su borde de arriba. Va en el `footer` de la sesión y no tapa la serie siguiente.
 */
export function RestTimerBar({ inert = false }: RestTimerBarProps) {
  const db = useDb();
  const { state, remainingSeconds } = useRestTimer();

  // Al llegar a cero el descanso se borra solo (ver `rest-timer`), y con él esta barra.
  if (!state) return null;

  const fraction = state.totalSeconds > 0 ? Math.min(1, remainingSeconds / state.totalSeconds) : 0;
  const clock = formatClock(remainingSeconds);

  return (
    <View style={[styles.container, inert && styles.inert]}>
      <RestProgressLine fraction={fraction} />
      <View style={styles.row}>
        <Txt variant="title" tabular score accessibilityLabel={`Rest, ${clock} left`}>
          {clock}
        </Txt>
        <View style={styles.info}>
          <Txt variant="caption" color="textSecondary">
            Rest
          </Txt>
          {state.exerciseName ? (
            <Txt variant="caption" color="textSecondary" numberOfLines={1}>
              {state.exerciseName}
            </Txt>
          ) : null}
        </View>
        <Pill title="−30" label="30 seconds less" onPress={() => void adjustRestTimer(db, -30)} />
        <Pill title="+30" label="30 seconds more" onPress={() => void adjustRestTimer(db, 30)} />
        <IconButton
          icon="skip_next"
          label="Skip rest"
          filled
          size={PILL_HEIGHT}
          onPress={() => void stopRestTimer(db)}
        />
      </View>
    </View>
  );
}

function Pill({ title, label, onPress }: { title: string; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      // Arriba y abajo llega a 48; a los lados poco, para no pisar el botón de al lado.
      hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: colors.surfaceAlt },
        pressed && styles.pressed,
      ]}>
      <Txt variant="label" tabular>
        {title}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // La barra de abajo de `Screen` tiene relleno: la línea de progreso lo cruza de borde a borde.
  container: { marginHorizontal: -spacing.lg, marginTop: -spacing.md },
  inert: { pointerEvents: 'none' },
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  info: { flex: 1, minWidth: 0 },
  pill: {
    height: PILL_HEIGHT,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
});
