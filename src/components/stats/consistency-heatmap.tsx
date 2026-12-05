import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Txt } from '@/components/ui/txt';
import { type ThemeColors, spacing, touchTarget, useTheme } from '@/constants/theme';
import { type DayCategory, type WeekColumn, getConsistency } from '@/db/consistency';
import { useQuery } from '@/db/hooks';
import { formatDayLong, todayIso } from '@/domain/dates';

import { rangeStart, type ChartRange } from './chart-range';
import { type CellKind, cellOrigin, cellPaths, dayAt, findCell } from './heatmap-geometry';
import { monthLabels, visibleYearLabels } from './heatmap-labels';
import { RangePicker } from './range-picker';

const GAP = 3;
const LABEL_WIDTH = 14;
const LABEL_GAP = spacing.xs;
const MAX_CELL = 28;
/** Más chicas ya no se pueden tocar: con más semanas de las que caben, el mapa se desliza. */
const MIN_CELL = 14;
const MONTH_ROW_HEIGHT = 18;
const MONTH_LABEL_WIDTH = 28;
const YEAR_LABEL_WIDTH = 36;
/** Etiquetas de fila: solo lunes, miércoles y viernes para que quede tranquilo. */
const ROW_LABELS = ['M', '', 'W', '', 'F', '', ''];

const CATEGORY_LABEL: Record<DayCategory, string> = {
  fuerza: 'Strength',
  calistenia: 'Calisthenics',
  cardio: 'Cardio',
  otro: 'Other',
};

function categoryColor(colors: ThemeColors, category: DayCategory): string {
  switch (category) {
    case 'fuerza':
      return colors.catFuerza;
    case 'calistenia':
      return colors.catCalistenia;
    case 'cardio':
      return colors.catCardio;
    case 'otro':
      return colors.textSecondary;
  }
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function defaultSelection(columns: WeekColumn[], today: string): string | null {
  const days = columns.flatMap((column) => column.days);
  const todayCell = days.find((day) => day.date === today);
  if (todayCell?.category) return todayCell.date;
  for (let i = days.length - 1; i >= 0; i -= 1) if (days[i].category) return days[i].date;
  return null;
}

function Swatch({ color }: { color: string }) {
  return <View style={[styles.swatch, { backgroundColor: color }]} />;
}

export function ConsistencyHeatmap() {
  const { colors } = useTheme();
  const router = useRouter();
  const today = todayIso();
  const [range, setRange] = useState<ChartRange>('3m');
  const { data } = useQuery((db) => {
    const start = rangeStart(range, todayIso());
    return getConsistency(db, todayIso(), start === null ? 'all' : { from: start });
  }, [range]);
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // Cuánto se deslizó el mapa: el año de lo que se ve queda fijo a la izquierda.
  const [scrollX, setScrollX] = useState(0);

  const changeRange = (next: ChartRange) => {
    setRange(next);
    // El día elegido puede quedar fuera del periodo nuevo: se vuelve al último entrenado.
    setPicked(null);
  };

  const columns = data?.weeks;
  const selectedDate = picked ?? (columns ? defaultSelection(columns, today) : null);
  const selectedCell = useMemo(
    () => (columns && selectedDate ? findCell(columns, selectedDate) : null),
    [columns, selectedDate],
  );
  const selected = selectedCell?.day;

  const count = data?.weeks.length ?? 14;
  const available = width - LABEL_WIDTH - LABEL_GAP;
  const cell = Math.max(
    MIN_CELL,
    Math.min(MAX_CELL, Math.floor((available - (count - 1) * GAP) / count)),
  );
  const step = cell + GAP;
  const gridWidth = count * cell + (count - 1) * GAP;
  const scrolls = gridWidth > available;
  const years = data ? visibleYearLabels(data.weeks, step, YEAR_LABEL_WIDTH, scrollX) : [];
  const headerHeight = MONTH_ROW_HEIGHT * (years.length > 0 ? 2 : 1);
  const dot = Math.max(5, Math.round(cell * 0.36));
  const radiusCell = Math.max(2, Math.round(cell / 4));
  const gridHeight = 7 * cell + 6 * GAP;

  // Todo el mapa son unos pocos trazos (uno por color), así que cuesta lo mismo con años de historial.
  const paths = useMemo(
    () => (columns ? cellPaths(columns, cell, step, radiusCell) : new Map<CellKind, string>()),
    [columns, cell, step, radiusCell],
  );
  const notes = useMemo(
    () =>
      (columns ?? []).flatMap((column, c) =>
        column.days.flatMap((day, r) =>
          day.note && !day.beforeStart && !day.inFuture ? [cellOrigin(c, r, step)] : [],
        ),
      ),
    [columns, step],
  );

  const subtitle = data
    ? [
        `${data.averageDaysPerWeek} ${data.averageDaysPerWeek === 1 ? 'day' : 'days'} per week`,
        data.streakWeeks > 0 ? plural(data.streakWeeks, 'week in a row', 'weeks in a row') : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : ' ';

  const fillOf = (kind: CellKind): string =>
    kind === 'empty' || kind === 'future' ? colors.surfaceAlt : categoryColor(colors, kind);

  const legendCategories: DayCategory[] = ['fuerza', 'calistenia', 'cardio'];
  if (data && data.byCategory.otro > 0) legendCategories.push('otro');

  // Sin ninguna sesión ni nota en todo el historial, no hay nada que mostrar.
  if (data && !data.hasHistory) return null;

  return (
    <Card>
      <Txt variant="heading">Consistency</Txt>
      <Txt variant="caption" color="textSecondary">
        {subtitle}
      </Txt>
      <RangePicker value={range} onChange={changeRange} />

      <View
        style={styles.gridArea}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {data && width > 0 ? (
          <View style={styles.gridRow}>
            {/* Los días de la semana quedan fijos a la izquierda; las semanas se deslizan. */}
            <View
              style={[
                styles.rowLabels,
                { width: LABEL_WIDTH, marginRight: LABEL_GAP, paddingTop: headerHeight },
              ]}>
              {ROW_LABELS.map((text, row) => (
                <View key={row} style={[styles.rowLabel, { height: cell }]}>
                  <Txt variant="caption" color="textMuted" numberOfLines={1}>
                    {text}
                  </Txt>
                </View>
              ))}
            </View>
            <ScrollView
              ref={scroll}
              horizontal
              scrollEnabled={scrolls}
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={32}
              onScroll={(event) => setScrollX(event.nativeEvent.contentOffset.x)}
              // Parte mostrando lo más reciente, al final.
              onContentSizeChange={(contentWidth) => {
                scroll.current?.scrollToEnd({ animated: false });
                setScrollX(Math.max(0, contentWidth - available));
              }}>
              <View style={{ width: gridWidth }}>
                {years.length > 0 ? (
                  <View style={styles.labelRow}>
                    {years.map((label) => (
                      <Txt
                        key={label.text}
                        variant="caption"
                        color="textSecondary"
                        numberOfLines={1}
                        style={[styles.year, { left: label.left }]}>
                        {label.text}
                      </Txt>
                    ))}
                  </View>
                ) : null}
                <View style={styles.labelRow}>
                  {monthLabels(data.weeks, step, MONTH_LABEL_WIDTH).map((label) => (
                    <Txt
                      key={label.index}
                      variant="caption"
                      color="textMuted"
                      numberOfLines={1}
                      style={[styles.month, { left: label.index * step }]}>
                      {label.text}
                    </Txt>
                  ))}
                </View>
                <Pressable
                  accessibilityLabel="Consistency map: tap a day to see it below"
                  onPress={(event) => {
                    const day = dayAt(
                      data.weeks,
                      event.nativeEvent.locationX,
                      event.nativeEvent.locationY,
                      step,
                    );
                    if (day) setPicked(day.date);
                  }}>
                  <Svg width={gridWidth} height={gridHeight}>
                    {[...paths].map(([kind, d]) =>
                      kind === 'future' ? (
                        <Path
                          key={kind}
                          d={d}
                          fill="none"
                          stroke={colors.border}
                          strokeWidth={StyleSheet.hairlineWidth}
                        />
                      ) : (
                        <Path key={kind} d={d} fill={fillOf(kind)} />
                      ),
                    )}
                    {selectedCell ? (
                      <Rect
                        x={cellOrigin(selectedCell.column, selectedCell.row, step).x + 1}
                        y={cellOrigin(selectedCell.column, selectedCell.row, step).y + 1}
                        width={cell - 2}
                        height={cell - 2}
                        rx={Math.max(1, radiusCell - 1)}
                        fill="none"
                        stroke={colors.text}
                        strokeWidth={2}
                      />
                    ) : null}
                    {notes.map(({ x, y }) => (
                      <Circle
                        key={`${x},${y}`}
                        cx={x + cell - dot / 2 + 1}
                        cy={y + dot / 2 - 1}
                        r={dot / 2}
                        fill={colors.negative}
                        stroke={colors.surface}
                        strokeWidth={1}
                      />
                    ))}
                  </Svg>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        ) : (
          // Mismo alto que la tarjeta cargada para que la pantalla no salte.
          <View style={styles.placeholder} />
        )}
      </View>

      {data ? (
        <>
          <View style={styles.legend}>
            {legendCategories.map((category) => (
              <View key={category} style={styles.legendItem}>
                <Swatch color={categoryColor(colors, category)} />
                <Txt variant="caption" color="textSecondary" tabular>
                  {`${CATEGORY_LABEL[category]} ${data.byCategory[category]}`}
                </Txt>
              </View>
            ))}
          </View>

          {selected ? (
            <View style={[styles.detail, { borderTopColor: colors.border }]}>
              <Txt variant="bodyStrong">{capitalize(formatDayLong(selected.date))}</Txt>
              <Txt color="textSecondary">
                {selected.category
                  ? `${CATEGORY_LABEL[selected.category]}${selected.summary ? ` · ${selected.summary}` : ''}`
                  : 'No workout'}
              </Txt>
              {selected.note ? <Txt color="textSecondary">{`Note: ${selected.note}`}</Txt> : null}
              {selected.workoutId !== null ? (
                <Button
                  title="View workout"
                  variant="ghost"
                  opens
                  style={styles.open}
                  onPress={() =>
                    router.push({
                      pathname: '/workout/[id]',
                      params: { id: String(selected.workoutId) },
                    })
                  }
                />
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  gridArea: { marginTop: spacing.sm },
  placeholder: { height: touchTarget * 3 },
  gridRow: { flexDirection: 'row' },
  labelRow: { height: MONTH_ROW_HEIGHT },
  month: { position: 'absolute', top: 0, width: MONTH_LABEL_WIDTH },
  year: { position: 'absolute', top: 0, width: YEAR_LABEL_WIDTH, fontWeight: '600' },
  rowLabels: { gap: GAP },
  rowLabel: { justifyContent: 'center', overflow: 'visible' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs, marginTop: spacing.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  detail: { marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  open: { alignSelf: 'flex-start', marginLeft: -spacing.lg },
});
