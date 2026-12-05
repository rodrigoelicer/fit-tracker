import { Pressable, StyleSheet, View } from 'react-native';

import { RecordBadge } from '@/components/stats/record-badge';
import { OpenArrow } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme, type ThemeColors } from '@/constants/theme';
import { formatRecordValue, type RecordEvent } from '@/db/records';
import { addMonths, formatAgo, monthName } from '@/domain/dates';

import { monthPace, streakText, type WeekDay, type WeekDayState } from './home-stats';

const DOT = 28;

export interface ProgressGlanceProps {
  today: string;
  week: WeekDay[];
  streakWeeks: number;
  /** Días entrenados este mes y el anterior hasta el mismo día. */
  month: { current: number; previous: number };
  /** Abre Progress. */
  onPress: () => void;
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
 * semana?") con la racha, y debajo el mes como barra contra el mes anterior a la misma fecha. Todo
 * el bloque abre Progress.
 */
export function ProgressGlance({ today, week, streakWeeks, month, onPress }: ProgressGlanceProps) {
  const { colors } = useTheme();
  const streak = streakText(streakWeeks);
  const trained = week.filter((day) => day.state === 'trained').length;
  const pace = monthPace(month.current, month.previous);
  const before = monthName(addMonths(today, -1));
  const days = `${month.current} ${month.current === 1 ? 'day' : 'days'}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`This week, ${trained} ${trained === 1 ? 'day' : 'days'} trained${streak ? `, ${streak}` : ''}. ${monthName(today)}, ${days}; ${before} by this day, ${month.previous}. Open Progress`}
      onPress={onPress}
      style={({ pressed }) => [styles.block, { borderColor: colors.border }, pressed && styles.pressed]}>
      <View style={styles.header}>
        <Txt variant="label" color="textSecondary" style={styles.flex}>
          This week
        </Txt>
        {streak ? (
          <Txt variant="caption" color="textMuted" tabular>
            {streak}
          </Txt>
        ) : null}
        <OpenArrow />
      </View>

      <View style={styles.week}>
        {week.map((day) => (
          <View key={day.date} style={styles.day}>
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
          </View>
        ))}
      </View>

      <View style={styles.monthRow}>
        <Txt variant="label" color="textSecondary" style={styles.flex}>
          {monthName(today)}
        </Txt>
        <Txt variant="bodyStrong" tabular>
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
    </Pressable>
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
      <Txt variant="bodyStrong" tabular>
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
  week: { flexDirection: 'row', marginBottom: spacing.sm },
  day: { flex: 1, alignItems: 'center', gap: spacing.xs },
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
