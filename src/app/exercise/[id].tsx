import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { BarChart } from '@/components/charts/bar-chart';
import { LineChart } from '@/components/charts/line-chart';
import {
  CHART_RANGES,
  defaultRange,
  filterByRange,
  rangePhrase,
  type ChartRange,
} from '@/components/stats/chart-range';
import { buildMetrics, describeSession, repSegments } from '@/components/stats/exercise-metrics';
import { IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import { useQuery, useWrite } from '@/db/hooks';
import { adjustExerciseRest, getExercise, REST_SECONDS_MAX, updateExercise } from '@/db/repo';
import { getExerciseSeries, type ExerciseSessionPoint } from '@/db/stats';
import type { Exercise } from '@/db/types';
import { formatDayAuto, formatDayWithYear, todayIso } from '@/domain/dates';
import {
  formatClock,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPace,
  formatWeight,
} from '@/domain/format';

interface Tile {
  label: string;
  value: string;
  note?: string;
}

function maxOf(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length ? Math.max(...present) : null;
}

function buildTiles(exercise: Exercise, series: ExerciseSessionPoint[]): Tile[] {
  const sessions: Tile = { label: 'Workouts', value: String(series.length) };
  const last = series[series.length - 1];

  if (exercise.kind === 'timed') {
    const best = maxOf(series.map((p) => p.bestDurationS));
    return [{ label: 'Best time', value: best === null ? '–' : formatDuration(best) }, sessions];
  }
  if (exercise.kind === 'cardio') {
    const farthest = maxOf(series.map((p) => (p.distanceKm > 0 ? p.distanceKm : null)));
    const total = series.reduce((sum, p) => sum + p.distanceKm, 0);
    const paces = series.flatMap((p) => (p.paceSPerKm === null ? [] : [p.paceSPerKm]));
    const tiles: Tile[] = [
      { label: 'Longest distance', value: farthest === null ? '–' : formatDistance(farthest) },
      { label: 'Total', value: formatDistance(total) },
    ];
    if (paces.length) tiles.push({ label: 'Best pace', value: formatPace(Math.min(...paces)) });
    return [...tiles, sessions];
  }
  if (exercise.usesWeight) {
    const top = maxOf(series.map((p) => p.topWeightKg));
    const firstReached = series.find((p) => p.topWeightKg === top);
    return [
      {
        label: 'Max weight',
        value: top === null ? '–' : formatWeight(top),
        note: firstReached ? formatDayAuto(firstReached.date) : undefined,
      },
      {
        label: 'Last workout',
        value: last?.topWeightKg == null ? '–' : formatWeight(last.topWeightKg),
      },
      sessions,
    ];
  }
  const bestSet = maxOf(series.map((p) => p.bestReps));
  const bestSession = maxOf(series.map((p) => p.reps));
  return [
    { label: 'Best set', value: bestSet === null ? '–' : formatNumber(bestSet) },
    { label: 'Most reps in a workout', value: bestSession === null ? '–' : formatNumber(bestSession) },
    sessions,
  ];
}

export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exerciseId = Number(id);
  const { data } = useQuery(
    async (db) => {
      if (!Number.isInteger(exerciseId)) return null;
      const exercise = await getExercise(db, exerciseId);
      if (!exercise) return null;
      return { exercise, series: await getExerciseSeries(db, exerciseId) };
    },
    [exerciseId],
  );
  const router = useRouter();
  const write = useWrite();
  const { colors } = useTheme();
  const [metricKey, setMetricKey] = useState<string | null>(null);
  // Sin elegir todavía: se abre en 3 meses, o en un periodo más largo si ahí no hay qué dibujar.
  const [rangeKey, setRangeKey] = useState<ChartRange | null>(null);
  // Se guarda la sesión (no el índice) para que siga seleccionada al cambiar de métrica.
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<number | null>(null);

  if (data === undefined) return <Screen>{null}</Screen>;
  if (data === null) {
    return (
      <Screen>
        <Txt color="textSecondary">Exercise not found</Txt>
      </Screen>
    );
  }

  const { exercise, series } = data;
  const metrics = buildMetrics(exercise, series);
  const metric = metrics.find((m) => m.key === metricKey) ?? metrics[0];
  const today = todayIso();
  const range = rangeKey ?? defaultRange(metric.items.map((item) => item.point.date), today);
  const items = filterByRange(metric.items, (item) => item.point.date, range, today);
  const found = items.findIndex((item) => item.point.workoutId === selectedWorkoutId);
  const selectedIndex = found >= 0 ? found : items.length - 1;
  const selected = items[selectedIndex];
  const select = (index: number) => setSelectedWorkoutId(items[index].point.workoutId);
  const stacked = metric.stacked === true;
  const isStrength = exercise.kind === 'strength';

  const recent = series.slice(-10).reverse();

  return (
    <Screen>
      <Stack.Screen options={{ title: exercise.name }} />

      <View style={styles.tiles}>
        {buildTiles(exercise, series).map((tile) => (
          <View
            key={tile.label}
            style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Txt variant="heading" tabular>
              {tile.value}
            </Txt>
            <Txt variant="caption" color="textSecondary">
              {tile.note ? `${tile.label} · ${tile.note}` : tile.label}
            </Txt>
          </View>
        ))}
      </View>

      <Card>
        {metrics.length > 1 ? (
          <View style={[styles.segmented, { backgroundColor: colors.surfaceAlt }]}>
            {metrics.map((m) => {
              const active = m.key === metric.key;
              return (
                <Pressable
                  key={m.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setMetricKey(m.key)}
                  style={[styles.segment, active && { backgroundColor: colors.surface }]}>
                  <Txt variant="label" color={active ? 'text' : 'textSecondary'}>
                    {m.label}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Txt variant="label" color="textSecondary">
            {metric.label}
          </Txt>
        )}

        {metric.items.length >= 2 ? (
          <View style={styles.ranges}>
            {CHART_RANGES.map((option) => {
              const active = option.key === range;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  hitSlop={6}
                  onPress={() => setRangeKey(option.key)}
                  style={[
                    styles.range,
                    { borderColor: active ? colors.accent : colors.border },
                    active && { backgroundColor: colors.accentSoft },
                  ]}>
                  <Txt variant="label" color={active ? 'accent' : 'textSecondary'}>
                    {option.label}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {items.length >= 2 ? (
          metric.kind === 'line' ? (
            <LineChart
              points={items.map((i) => ({ date: i.point.date, value: i.value }))}
              selectedIndex={selectedIndex}
              onSelect={select}
              formatY={metric.formatAxis}
              color={colors.accent}
            />
          ) : (
            <BarChart
              bars={items.map((i) => ({
                date: i.point.date,
                segments: metric.key === 'reps'
                  ? repSegments(i.point, colors, stacked)
                  : [{ value: i.value, fill: colors.accent }],
              }))}
              selectedIndex={selectedIndex}
              onSelect={select}
              formatY={metric.formatAxis}
            />
          )
        ) : (
          <Txt color="textSecondary">
            {metric.items.length < 2
              ? 'Not enough workouts for a chart yet'
              : items.length === 0
                ? `No workouts in ${rangePhrase(range)}`
                : `Only one workout in ${rangePhrase(range)}`}
          </Txt>
        )}

        {stacked ? (
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: colors.accent, borderColor: colors.accent }]} />
              <Txt variant="caption" color="textSecondary">
                Unassisted
              </Txt>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: colors.accentSoft, borderColor: colors.accent }]} />
              <Txt variant="caption" color="textSecondary">
                With band
              </Txt>
            </View>
          </View>
        ) : null}
        {metric.caption ? (
          <Txt variant="caption" color="textSecondary">
            {metric.caption}
          </Txt>
        ) : null}

        {selected ? (
          <View style={styles.detail}>
            <Txt variant="caption" color="textSecondary">
              {formatDayWithYear(selected.point.date)}
            </Txt>
            <Txt variant="bodyStrong" tabular>
              {metric.formatValue(selected.point)}
            </Txt>
          </View>
        ) : null}
      </Card>

      <Card>
        <Txt variant="heading">Exercise settings</Txt>
        <View style={styles.settingRow}>
          <Txt>Rest</Txt>
          <View style={styles.restControl}>
            <IconButton
              icon="remove"
              label="Less rest"
              filled
              disabled={exercise.restSeconds <= 0}
              onPress={() => void write((db) => adjustExerciseRest(db, exercise.id, -30))}
            />
            <Txt variant="heading" tabular center style={styles.restValue}>
              {exercise.restSeconds > 0 ? formatClock(exercise.restSeconds) : 'No rest'}
            </Txt>
            <IconButton
              icon="add"
              label="More rest"
              filled
              disabled={exercise.restSeconds >= REST_SECONDS_MAX}
              onPress={() => void write((db) => adjustExerciseRest(db, exercise.id, 30))}
            />
          </View>
        </View>
        {isStrength ? (
          <>
            <View style={styles.settingRow}>
              <Txt>Uses weight</Txt>
              <Switch
                accessibilityLabel="Uses weight"
                value={exercise.usesWeight}
                onValueChange={(usesWeight) => write((db) => updateExercise(db, exercise.id, { usesWeight }))}
                trackColor={{ true: colors.accent, false: colors.border }}
                thumbColor={colors.surface}
              />
            </View>
            <View style={styles.settingRow}>
              <Txt>Uses resistance band</Txt>
              <Switch
                accessibilityLabel="Uses resistance band"
                value={exercise.usesBand}
                onValueChange={(usesBand) => write((db) => updateExercise(db, exercise.id, { usesBand }))}
                trackColor={{ true: colors.accent, false: colors.border }}
                thumbColor={colors.surface}
              />
            </View>
          </>
        ) : null}
      </Card>

      {recent.length > 0 ? (
        <View style={styles.recent}>
          <Txt variant="heading">Recent workouts</Txt>
          <Card style={styles.list}>
            {recent.map((point, i) => (
              <Pressable
                key={point.workoutId}
                accessibilityRole="button"
                onPress={() =>
                  router.push({ pathname: '/workout/[id]', params: { id: String(point.workoutId) } })
                }
                style={({ pressed }) => [
                  styles.item,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                  pressed && styles.pressed,
                ]}>
                <View style={styles.itemText}>
                  <Txt variant="bodyStrong">{formatDayAuto(point.date)}</Txt>
                  <Txt variant="caption" color="textSecondary">
                    {describeSession(exercise, point)}
                  </Txt>
                </View>
                <Icon name="chevron_right" color="textMuted" />
              </Pressable>
            ))}
          </Card>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: spacing.xs },
  segment: {
    flex: 1,
    minHeight: touchTarget - 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  ranges: { flexDirection: 'row', gap: spacing.sm },
  range: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  legend: { flexDirection: 'row', gap: spacing.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 12, height: 12, borderRadius: 3, borderWidth: 1.5 },
  detail: { gap: 2, minHeight: 40 },
  restControl: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  restValue: { minWidth: 96 },
  settingRow: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  recent: { gap: spacing.sm },
  list: { padding: 0, gap: 0 },
  item: {
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  itemText: { flex: 1 },
  pressed: { opacity: 0.7 },
});
