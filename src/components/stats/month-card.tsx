import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/button';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, type ColorName } from '@/constants/theme';
import { useQuery } from '@/db/hooks';
import { comparisonRanges, getMonthComparison, type ComparisonLine } from '@/db/stats';
import { addMonths, formatMonthYear, monthKey, monthName, todayIso } from '@/domain/dates';
import { formatChange, formatNumber } from '@/domain/format';

export interface MonthCardProps {
  /** Cualquier fecha dentro del mes a mostrar ('YYYY-MM-DD'). Por defecto, hoy. */
  month?: string;
  /** Si se pasa, la tarjeta muestra flechas ‹ › y llama a esto con una fecha del nuevo mes. */
  onChangeMonth?: (month: string) => void;
}

const PLACEHOLDER_ROWS = 5;

const CHANGE_COLOR = {
  up: 'positive',
  new: 'positive',
  down: 'negative',
  same: 'textMuted',
} as const satisfies Record<string, ColorName>;

function dayOf(iso: string): number {
  return Number(iso.slice(8, 10));
}

/** `compare` en false deja solo el valor del mes: no hay mes anterior con qué compararlo. */
function Row({ line, compare }: { line: ComparisonLine; compare: boolean }) {
  const change = formatChange(line.current, line.previous, line.unit);
  const unit = line.unit === 'días' ? '' : ` ${line.unit}`;
  return (
    <View style={styles.row}>
      <Txt variant="body" color="textSecondary" style={styles.label}>
        {line.label}
      </Txt>
      <View style={styles.values}>
        <Txt variant="bodyStrong" tabular>
          {formatNumber(line.current)}
          {unit}
        </Txt>
        {compare ? (
          <Txt variant="caption" color="textMuted" tabular>
            {`prev ${formatNumber(line.previous)} · `}
            <Txt variant="caption" color={CHANGE_COLOR[change.direction]} tabular>
              {change.text}
            </Txt>
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

/** Comparación del mes contra el anterior, cada línea en su propia unidad. */
export function MonthCard({ month, onChangeMonth }: MonthCardProps) {
  const today = todayIso();
  const shown = month ?? today;
  const { data: comparison } = useQuery((db) => getMonthComparison(db, shown, today), [shown]);
  const ranges = comparisonRanges(shown, today);

  // Un mes sin nada no se compara (serían puros ceros), y contra un mes anterior sin nada tampoco.
  const nothingThisMonth = comparison?.lines.every((l) => l.current === 0) ?? false;
  const nothingBefore = comparison?.lines.every((l) => l.previous === 0) ?? false;
  const subtitle = nothingThisMonth
    ? null
    : nothingBefore
      ? `Nothing logged in ${monthName(ranges.previous.from)} to compare with`
      : ranges.partial
        ? `Up to day ${dayOf(ranges.current.to)}, vs ${monthName(ranges.previous.to)} up to day ${dayOf(ranges.previous.to)}`
        : `Compared with all of ${monthName(ranges.previous.from)}`;

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.title}>
          <Txt variant="heading">{formatMonthYear(shown)}</Txt>
          {subtitle ? (
            <Txt variant="caption" color="textSecondary">
              {subtitle}
            </Txt>
          ) : null}
        </View>
        {onChangeMonth ? (
          <View style={styles.arrows}>
            <IconButton
              icon="chevron_left"
              label="Previous month"
              onPress={() => onChangeMonth(addMonths(shown, -1))}
            />
            <IconButton
              icon="chevron_right"
              label="Next month"
              disabled={monthKey(shown) >= monthKey(today)}
              onPress={() => onChangeMonth(addMonths(shown, 1))}
            />
          </View>
        ) : null}
      </View>
      {comparison === undefined ? (
        // Misma altura que la tarjeta cargada para que la pantalla no salte.
        <View style={styles.placeholder} />
      ) : nothingThisMonth ? (
        <View style={styles.empty}>
          <Txt color="textSecondary">No workouts this month</Txt>
        </View>
      ) : (
        comparison.lines.map((line) => <Row key={line.key} line={line} compare={!nothingBefore} />)
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flexShrink: 1 },
  arrows: { flexDirection: 'row' },
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  label: { flexShrink: 1 },
  values: { alignItems: 'flex-end' },
  placeholder: { minHeight: touchTarget * PLACEHOLDER_ROWS, justifyContent: 'center' },
  empty: { minHeight: touchTarget * 2, justifyContent: 'center' },
});
