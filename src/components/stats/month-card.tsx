import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/ui/button';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
import { useQuery } from '@/db/hooks';
import { comparisonRanges, getMonthComparison, type ComparisonLine } from '@/db/stats';
import { addMonths, formatMonthYear, monthKey, monthName, todayIso } from '@/domain/dates';

import { columnTitles, differenceText, tableLabel, tableNumber } from './month-table';

export interface MonthCardProps {
  /** Cualquier fecha dentro del mes a mostrar ('YYYY-MM-DD'). Por defecto, hoy. */
  month?: string;
  /** Si se pasa, el encabezado muestra flechas ‹ › y llama a esto con una fecha del nuevo mes. */
  onChangeMonth?: (month: string) => void;
}

const PLACEHOLDER_ROWS = 5;
/**
 * Columnas de números con ancho fijo, para que los dígitos de una fila queden bajo los de la otra
 * y el ojo compare en vertical.
 */
const CURRENT_WIDTH = 64;
const PREVIOUS_WIDTH = 64;
const DIFFERENCE_WIDTH = 76;

/**
 * Una línea de la tabla: la etiqueta con su unidad, este mes, el anterior y la diferencia. Sin
 * `compare` (el mes anterior va en cero) queda solo el valor de este mes.
 */
function Row({
  line,
  compare,
  titles,
}: {
  line: ComparisonLine;
  compare: boolean;
  titles: { current: string; previous: string };
}) {
  const { colors } = useTheme();
  const current = tableNumber(line.current, line.unit);
  const previous = tableNumber(line.previous, line.unit);
  const difference = differenceText(line);
  return (
    <View
      accessible
      accessibilityLabel={`${tableLabel(line)}: ${current} in ${titles.current}${compare ? `, ${previous} in ${titles.previous}, ${difference === '=' ? 'same' : difference.replace('▲', 'up').replace('▼', 'down')}` : ''}`}
      style={[styles.row, { borderTopColor: colors.border }]}>
      <Txt variant="body" color="textSecondary" style={styles.label}>
        {tableLabel(line)}
      </Txt>
      <Txt variant="bodyStrong" tabular score style={[styles.number, { width: CURRENT_WIDTH }]}>
        {current}
      </Txt>
      {compare ? (
        <>
          <Txt variant="body" color="textMuted" tabular score style={[styles.number, { width: PREVIOUS_WIDTH }]}>
            {previous}
          </Txt>
          <Txt variant="label" color="textMuted" tabular style={[styles.number, { width: DIFFERENCE_WIDTH }]}>
            {difference}
          </Txt>
        </>
      ) : null}
    </View>
  );
}

/** Comparación del mes contra el anterior en una tabla, cada línea en su propia unidad. */
export function MonthCard({ month, onChangeMonth }: MonthCardProps) {
  const today = todayIso();
  const shown = month ?? today;
  const { data: comparison } = useQuery((db) => getMonthComparison(db, shown, today), [shown]);
  const ranges = comparisonRanges(shown, today);
  // Los títulos de las columnas dicen qué se compara ("Dec 1–5" y "Nov 1–5", o "Nov" y "Oct"):
  // así no hace falta una frase que lo explique.
  const titles = columnTitles(ranges);

  // Un mes sin nada no se compara (serían puros ceros), y contra un mes anterior sin nada tampoco.
  const nothingThisMonth = comparison?.lines.every((l) => l.current === 0) ?? false;
  const nothingBefore = comparison?.lines.every((l) => l.previous === 0) ?? false;

  return (
    <View>
      <View style={styles.header}>
        <Txt variant="heading" style={styles.title}>
          {formatMonthYear(shown)}
        </Txt>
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
        // Misma altura que la tabla cargada para que la pantalla no salte.
        <View style={styles.placeholder} />
      ) : nothingThisMonth ? (
        // Una línea: a comienzos de mes un bloque alto y vacío ocupaba media pantalla.
        <Txt color="textSecondary" style={styles.note}>
          {`No workouts in ${monthName(shown)}`}
        </Txt>
      ) : (
        <View style={styles.table}>
          <View style={[styles.row, styles.headRow]}>
            <View style={styles.label} />
            <Txt variant="caption" color="textMuted" style={[styles.number, { width: CURRENT_WIDTH }]}>
              {titles.current}
            </Txt>
            {nothingBefore ? null : (
              <>
                <Txt variant="caption" color="textMuted" style={[styles.number, { width: PREVIOUS_WIDTH }]}>
                  {titles.previous}
                </Txt>
                <View style={{ width: DIFFERENCE_WIDTH }} />
              </>
            )}
          </View>
          {comparison.lines.map((line) => (
            <Row key={line.key} line={line} compare={!nothingBefore} titles={titles} />
          ))}
          {nothingBefore ? (
            <Txt variant="caption" color="textMuted" style={styles.note}>
              {`Nothing logged in ${monthName(ranges.previous.from)} to compare with`}
            </Txt>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flexShrink: 1 },
  arrows: { flexDirection: 'row' },
  table: { marginTop: spacing.xs },
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  headRow: { minHeight: 28, borderTopWidth: 0 },
  label: { flex: 1 },
  number: { textAlign: 'right' },
  placeholder: { minHeight: touchTarget * PLACEHOLDER_ROWS, justifyContent: 'center' },
  note: { marginTop: spacing.xs },
});
