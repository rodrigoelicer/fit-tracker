import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/ui/button';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
import { useQuery } from '@/db/hooks';
import { comparisonRanges, getMonthComparison, type ComparisonLine } from '@/db/stats';
import { addMonths, formatMonthYear, monthKey, monthName, todayIso } from '@/domain/dates';
import { formatNumber } from '@/domain/format';

export interface MonthCardProps {
  /** Cualquier fecha dentro del mes a mostrar ('YYYY-MM-DD'). Por defecto, hoy. */
  month?: string;
  /** Si se pasa, el encabezado muestra flechas ‹ › y llama a esto con una fecha del nuevo mes. */
  onChangeMonth?: (month: string) => void;
}

const PLACEHOLDER_ROWS = 5;
/** Ancho fijo de las columnas de valores: así el mes actual y el anterior quedan alineados. */
const CURRENT_WIDTH = 96;
const PREVIOUS_WIDTH = 72;

function dayOf(iso: string): number {
  return Number(iso.slice(8, 10));
}

/** "Dec": el nombre corto del mes para el encabezado de cada columna. */
function shortMonth(iso: string): string {
  return monthName(iso).slice(0, 3);
}

/**
 * Una línea de la tabla. `compare` en false deja solo el valor del mes: no hay mes anterior con
 * qué compararlo. Sin porcentajes ni colores: dos números lado a lado y que el ojo compare.
 */
function Row({ line, compare, last }: { line: ComparisonLine; compare: boolean; last: boolean }) {
  const { colors } = useTheme();
  const unit = line.unit === 'días' ? '' : ` ${line.unit}`;
  return (
    <View
      style={[
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
      ]}>
      <Txt variant="body" color="textSecondary" style={styles.label}>
        {line.label}
      </Txt>
      <Txt variant="bodyStrong" tabular style={[styles.current, { width: CURRENT_WIDTH }]}>
        {`${formatNumber(line.current)}${unit}`}
      </Txt>
      {compare ? (
        <Txt variant="body" color="textMuted" tabular style={[styles.previous, { width: PREVIOUS_WIDTH }]}>
          {formatNumber(line.previous)}
        </Txt>
      ) : null}
    </View>
  );
}

/** Comparación del mes contra el anterior en una tabla, cada línea en su propia unidad. */
export function MonthCard({ month, onChangeMonth }: MonthCardProps) {
  const { colors } = useTheme();
  const today = todayIso();
  const shown = month ?? today;
  const { data: comparison } = useQuery((db) => getMonthComparison(db, shown, today), [shown]);
  const ranges = comparisonRanges(shown, today);

  // Un mes sin nada no se compara (serían puros ceros), y contra un mes anterior sin nada tampoco.
  const nothingThisMonth = comparison?.lines.every((l) => l.current === 0) ?? false;
  const nothingBefore = comparison?.lines.every((l) => l.previous === 0) ?? false;
  const caption = nothingThisMonth
    ? null
    : nothingBefore
      ? `Nothing logged in ${monthName(ranges.previous.from)} to compare with`
      : ranges.partial
        ? `Both months up to day ${dayOf(ranges.current.to)}`
        : `Compared with all of ${monthName(ranges.previous.from)}`;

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
      {caption ? (
        <Txt variant="caption" color="textMuted">
          {caption}
        </Txt>
      ) : null}

      {comparison === undefined ? (
        // Misma altura que la tabla cargada para que la pantalla no salte.
        <View style={styles.placeholder} />
      ) : nothingThisMonth ? (
        // Una línea: a comienzos de mes un bloque alto y vacío ocupaba media pantalla.
        <Txt color="textSecondary" style={styles.empty}>
          {`No workouts in ${monthName(shown)}`}
        </Txt>
      ) : (
        <View style={styles.table}>
          <View
            style={[
              styles.row,
              styles.headRow,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
            ]}>
            <View style={styles.label} />
            <Txt variant="caption" color="textMuted" style={[styles.current, { width: CURRENT_WIDTH }]}>
              {shortMonth(ranges.current.from)}
            </Txt>
            {nothingBefore ? null : (
              <Txt variant="caption" color="textMuted" style={[styles.previous, { width: PREVIOUS_WIDTH }]}>
                {shortMonth(ranges.previous.from)}
              </Txt>
            )}
          </View>
          {comparison.lines.map((line, i) => (
            <Row
              key={line.key}
              line={line}
              compare={!nothingBefore}
              last={i === comparison.lines.length - 1}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flexShrink: 1 },
  arrows: { flexDirection: 'row' },
  table: { marginTop: spacing.sm },
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headRow: { minHeight: 32 },
  label: { flex: 1 },
  current: { textAlign: 'right' },
  previous: { textAlign: 'right' },
  placeholder: { minHeight: touchTarget * PLACEHOLDER_ROWS, justifyContent: 'center' },
  empty: { marginTop: spacing.xs },
});
