import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { OpenArrow } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
import { type DayCategory, type DayCell, type WeekColumn, getConsistency } from '@/db/consistency';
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

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Tuesday 1 December · Strength", o "… · No workout" si ese día no se entrenó. */
function dayLine(day: DayCell): string {
  const category = day.category ? CATEGORY_LABEL[day.category] : 'No workout';
  return `${capitalize(formatDayLong(day.date))} · ${category}`;
}

function defaultSelection(columns: WeekColumn[], today: string): string | null {
  const days = columns.flatMap((column) => column.days);
  const todayCell = days.find((day) => day.date === today);
  if (todayCell?.category) return todayCell.date;
  for (let i = days.length - 1; i >= 0; i -= 1) if (days[i].category) return days[i].date;
  return null;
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

  // Un solo color: todo día entrenado va en el acento sin importar el tipo de entrenamiento (el
  // tipo se lee al tocar el día). Así el mapa no necesita leyenda.
  const fillOf = (kind: CellKind): string =>
    kind === 'empty' || kind === 'future' ? colors.surfaceAlt : colors.accent;

  // Sin ninguna sesión ni nota en todo el historial, no hay nada que mostrar.
  if (data && !data.hasHistory) return null;

  return (
    <View>
      <View style={styles.header}>
        <Txt variant="heading">Consistency</Txt>
        <RangePicker value={range} onChange={changeRange} />
      </View>
      <Txt variant="caption" color="textMuted">
        {subtitle}
      </Txt>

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
                        // Marca de "ese día tiene una nota": antes en rojo/naranja, ahora neutra
                        // (el color queda reservado para los datos).
                        fill={colors.text}
                        stroke={colors.background}
                        strokeWidth={1}
                      />
                    ))}
                  </Svg>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        ) : (
          // Mismo alto que el mapa cargado para que la pantalla no salte.
          <View style={styles.placeholder} />
        )}
      </View>

      {selected ? (
        <View style={styles.detail}>
          {selected.workoutId !== null ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${capitalize(formatDayLong(selected.date))}, view workout`}
              onPress={() =>
                router.push({ pathname: '/workout/[id]', params: { id: String(selected.workoutId) } })
              }
              style={({ pressed }) => [styles.detailRow, pressed && styles.pressed]}>
              <Txt variant="bodyStrong" style={styles.detailText}>
                {dayLine(selected)}
              </Txt>
              <OpenArrow />
            </Pressable>
          ) : (
            <View style={styles.detailRow}>
              <Txt variant="body" color="textSecondary" style={styles.detailText}>
                {dayLine(selected)}
              </Txt>
            </View>
          )}
          {selected.note ? (
            <Txt variant="caption" color="textMuted">{`Note: ${selected.note}`}</Txt>
          ) : null}
        </View>
      ) : null}
    </View>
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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  detail: { marginTop: spacing.sm },
  detailRow: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  detailText: { flex: 1 },
  pressed: { opacity: 0.7 },
});
