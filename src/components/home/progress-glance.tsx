import { Pressable, StyleSheet, View } from 'react-native';

import { RecordBadge } from '@/components/stats/record-badge';
import { OpenArrow } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme, type ThemeColors } from '@/constants/theme';
import { formatRecordValue, type RecordEvent } from '@/db/records';
import { addMonths, formatAgo, formatDayLong, monthName } from '@/domain/dates';

import { monthPace, streakText, type WeekDay, type WeekDayState } from './home-stats';

const DOT = 28;

export interface ProgressGlanceProps {
  today: string;
  week: WeekDay[];
  streakWeeks: number;
  /** Días entrenados este mes y el anterior hasta el mismo día. */
  month: { current: number; previous: number };
  /** Abre Progress: solo desde la racha. */
  onOpenProgress: () => void;
  /** Abre la sesión de un día entrenado. */
  onOpenWorkout: (workoutId: number) => void;
}

function dotStyle(state: WeekDayState, colors: ThemeColors) {
  switch (state) {
    case 'trained':
      return { backgroundColor: colors.accent };
    case 'today':
      return { borderWidth: 2, borderColor: colors.text };
    case 'missed':
      return { borderWidth: 1.5, borderColor: colors.border };
    case 'future':
      return null;
  }
}

/**
 * El progreso de un vistazo en el inicio: la semana en curso (lo que más motiva: "¿cumplí esta
 * semana?") con la racha, y debajo el mes como barra contra el mes anterior a la misma fecha. Un día
 * entrenado abre su sesión; la racha abre Progress; el resto no hace nada.
 */
export function ProgressGlance({
  today,
  week,
  streakWeeks,
  month,
  onOpenProgress,
  onOpenWorkout,
}: ProgressGlanceProps) {
  const { colors } = useTheme();
  const streak = streakText(streakWeeks);
  const pace = monthPace(month.current, month.previous);
  const before = monthName(addMonths(today, -1));
  const days = `${month.current} ${month.current === 1 ? 'day' : 'days'}`;

  return (
    <View style={[styles.block, { borderColor: colors.border }]}>
      <View style={styles.header}>
        <Txt variant="label" color="textSecondary" style={styles.flex}>
          This week
        </Txt>
        {streak ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${streak}. Open Progress`}
            hitSlop={{ top: 12, bottom: 12, left: 8 }}
            onPress={onOpenProgress}
            style={({ pressed }) => [styles.streak, pressed && styles.pressed]}>
            <Txt variant="caption" color="textMuted" tabular>
              {streak}
            </Txt>
            <OpenArrow />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.week}>
        {week.map((day) => {
          const content = (
            <>
              <Txt
                variant="caption"
                color={day.isToday ? 'text' : 'textMuted'}
                style={day.isToday && styles.todayLetter}>
                {day.letter}
              </Txt>
              <View style={styles.dotBox}>
                {day.state === 'future' ? (
                  <View style={[styles.futureDot, { backgroundColor: colors.border }]} />
                ) : (
                  <View style={[styles.dot, dotStyle(day.state, colors)]} />
                )}
              </View>
            </>
          );
          const workoutId = day.workoutId;
          // Solo un día entrenado se puede tocar: abre la sesión de ese día.
          if (workoutId === null) {
            return (
              <View
                key={day.date}
                accessible
                accessibilityLabel={`${formatDayLong(day.date)}, not trained`}
                style={styles.day}>
                {content}
              </View>
            );
          }
          return (
            <Pressable
              key={day.date}
              accessibilityRole="button"
              accessibilityLabel={`${formatDayLong(day.date)}, trained. Open workout`}
              onPress={() => onOpenWorkout(workoutId)}
              style={({ pressed }) => [styles.day, pressed && styles.pressed]}>
              {content}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.monthRow}>
        <Txt variant="label" color="textSecondary" style={styles.flex}>
          {monthName(today)}
        </Txt>
        <Txt variant="bodyStrong" tabular score>
          {days}
        </Txt>
      </View>
      {/* La barra llena son los días de este mes; la raya, dónde ibas el mes anterior a esta fecha. */}
      <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
        <View
          style={[styles.fill, { width: `${pace.fill * 100}%`, backgroundColor: colors.accent }]}
        />
        {pace.mark !== null ? (
          <View
            style={[styles.mark, { left: `${pace.mark * 100}%`, backgroundColor: colors.textSecondary }]}
          />
        ) : null}
      </View>
      <Txt variant="caption" color="textMuted" tabular>
        {month.previous === 0 ? `Nothing logged in ${before}` : `${before} by this day: ${month.previous}`}
      </Txt>
    </View>
  );
}

/** El último récord, en una fila que abre su ejercicio. Solo se muestra mientras es reciente. */
export function RecentRecordRow({
  record,
  today,
  onPress,
}: {
  record: RecordEvent;
  today: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const value = formatRecordValue(record.metric, record.value);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`New record, ${record.exerciseName}, ${value}, ${formatAgo(record.date, today)}. Open exercise`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.record,
        { borderBottomColor: colors.border },
        pressed && styles.pressed,
      ]}>
      <RecordBadge metric={record.metric} />
      <View style={styles.flex}>
        <Txt variant="body" numberOfLines={1}>
          {record.exerciseName}
        </Txt>
        <Txt variant="caption" color="textMuted">
          {formatAgo(record.date, today)}
        </Txt>
      </View>
      <Txt variant="bodyStrong" tabular score>
        {value}
      </Txt>
      <OpenArrow />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  block: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  week: { flexDirection: 'row', marginBottom: spacing.sm },
  day: { flex: 1, alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xs },
  todayLetter: { fontWeight: '700' },
  dotBox: { width: DOT, height: DOT, alignItems: 'center', justifyContent: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  futureDot: { width: 6, height: 6, borderRadius: 3 },
  monthRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  track: { height: 6, borderRadius: 3 },
  fill: { height: '100%', borderRadius: 3 },
  // Más alta que la barra, para que se vea encima de la parte llena.
  mark: { position: 'absolute', top: -3, width: 2, height: 12, marginLeft: -1, borderRadius: 1 },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touchTarget + 8,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
