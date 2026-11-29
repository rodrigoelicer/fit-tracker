import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, useTheme } from '@/constants/theme';
import { useDb } from '@/db/hooks';
import { formatClock } from '@/domain/format';
import { adjustRestTimer, stopRestTimer, useRestTimer } from '@/services/rest-timer';

/** Barra fija del descanso: cuenta regresiva grande, progreso y acciones. Va en el `footer` de la sesión. */
export function RestTimerBar() {
  const db = useDb();
  const { colors } = useTheme();
  const { state, remainingSeconds, finished } = useRestTimer();

  if (!state) return null;

  if (finished) {
    return (
      <View style={styles.finishedRow}>
        <Icon name="check_circle" size={32} color="positive" />
        <View style={styles.flex}>
          <Txt variant="heading">Descanso terminado</Txt>
          {state.exerciseName ? (
            <Txt variant="caption" color="textSecondary" numberOfLines={1}>
              {state.exerciseName}
            </Txt>
          ) : null}
        </View>
        <Button title="Cerrar" variant="secondary" onPress={() => void stopRestTimer(db)} />
      </View>
    );
  }

  const fraction = state.totalSeconds > 0 ? Math.min(1, remainingSeconds / state.totalSeconds) : 0;

  return (
    <View style={styles.container}>
      <View style={styles.timeRow}>
        <Txt variant="display" tabular accessibilityLabel={`Descanso, quedan ${formatClock(remainingSeconds)}`}>
          {formatClock(remainingSeconds)}
        </Txt>
        <View style={styles.flex}>
          <Txt variant="label" color="textSecondary">
            Descanso
          </Txt>
          {state.exerciseName ? (
            <Txt variant="caption" color="textMuted" numberOfLines={1}>
              {state.exerciseName}
            </Txt>
          ) : null}
        </View>
      </View>
      <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
        <View
          style={[styles.fill, { backgroundColor: colors.accent, width: `${Math.round(fraction * 100)}%` }]}
        />
      </View>
      <View style={styles.actions}>
        <Button
          title="−30 s"
          variant="secondary"
          onPress={() => void adjustRestTimer(db, -30)}
          style={styles.action}
        />
        <Button
          title="+30 s"
          variant="secondary"
          onPress={() => void adjustRestTimer(db, 30)}
          style={styles.action}
        />
        <Button
          title="Saltar"
          variant="ghost"
          icon="skip_next"
          onPress={() => void stopRestTimer(db)}
          style={styles.action}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  flex: { flex: 1 },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  track: {
    height: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  action: { flex: 1, paddingHorizontal: spacing.sm },
  finishedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
  },
});
