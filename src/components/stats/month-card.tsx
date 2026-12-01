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

function Row({ line }: { line: ComparisonLine }) {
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
        <Txt variant="caption" color="textMuted" tabular>
          {`prev ${formatNumber(line.previous)} · `}
          <Txt variant="caption" color={CHANGE_COLOR[change.direction]} tabular>
            {change.text}
          </Txt>
        </Txt>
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

  const subtitle = ranges.partial
    ? `Up to day ${dayOf(ranges.current.to)}, vs ${monthName(ranges.previous.to)} up to day ${dayOf(ranges.previous.to)}`
    : `Compared with all of ${monthName(ranges.previous.from)}`;
  const empty = comparison?.lines.every((l) => l.current === 0 && l.previous === 0) ?? false;

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.title}>
          <Txt variant="heading">{formatMonthYear(shown)}</Txt>
          <Txt variant="caption" color="textSecondary">
            {subtitle}
          </Txt>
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
      ) : empty ? (
        <View style={styles.placeholder}>
          <Txt color="textSecondary">Nothing logged in these months</Txt>
        </View>
      ) : (
        comparison.lines.map((line) => <Row key={line.key} line={line} />)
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
});
