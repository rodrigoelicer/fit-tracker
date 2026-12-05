import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { BarChart } from '@/components/charts/bar-chart';
import { LineChart } from '@/components/charts/line-chart';
import {
  defaultRange,
  filterByRange,
  rangeDomain,
  rangePhrase,
  type ChartRange,
} from '@/components/stats/chart-range';
import { groupingFor, groupItems } from '@/components/stats/chart-groups';
import { buildMetrics, describeSession, repSegments } from '@/components/stats/exercise-metrics';
import { buildTiles } from '@/components/stats/exercise-tiles';
import { RangePicker } from '@/components/stats/range-picker';
import { categoryTitle, exerciseType } from '@/components/exercises/exercise-list';
import { IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { OpenArrow } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import { useQuery, useWrite } from '@/db/hooks';
import { adjustExerciseRest, getExercise, REST_SECONDS_MAX, updateExercise } from '@/db/repo';
import { getExerciseSeries } from '@/db/stats';
import { formatDayAuto, todayIso } from '@/domain/dates';
import { formatClock } from '@/domain/format';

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
  // Se guarda la clave (no el índice) de la sesión, semana o mes, para que siga elegida al cambiar
  // de métrica.
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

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
  const domain = rangeDomain(range, items.map((item) => item.point.date), today);
  // En barras de periodos largos, una barra por semana o por mes con el promedio por sesión.
  const grouping = groupingFor(range, metric.kind);
  const entries = groupItems(items, grouping);
  const found = entries.findIndex((entry) => entry.key === selectedKey);
  const selectedIndex = found >= 0 ? found : entries.length - 1;
  const selected = entries[selectedIndex];
  const select = (index: number) => setSelectedKey(entries[index].key);
  const stacked = metric.stacked === true;
  const isStrength = exercise.kind === 'strength';

  const recent = series.slice(-10).reverse();

  return (
    <Screen>
      <Stack.Screen options={{ title: exercise.name }} />

      <View style={styles.tiles}>
        {buildTiles(exercise, series, today).map((tile) => {
          const workoutId = tile.workoutId;
          const content = (
            <View style={styles.tileText}>
              <Txt variant="heading" tabular>
                {tile.value}
              </Txt>
              <Txt variant="caption" color="textSecondary">
                {tile.label}
              </Txt>
              {tile.date ? (
                <Txt variant="caption" color="textMuted">
                  {tile.date}
                </Txt>
              ) : null}
            </View>
          );
          const tileStyle = [styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }];
          if (workoutId === undefined) {
            return (
              <View key={tile.label} style={tileStyle}>
                {content}
              </View>
            );
          }
          return (
            <Pressable
              key={tile.label}
              accessibilityRole="button"
              accessibilityLabel={`${tile.label} ${tile.value}, ${tile.date ?? ''}, open workout`}
              onPress={() =>
                router.push({ pathname: '/workout/[id]', params: { id: String(workoutId) } })
              }
              style={({ pressed }) => [tileStyle, pressed && styles.pressed]}>
              {content}
              <OpenArrow />
            </Pressable>
          );
        })}
      </View>

      <Card>
        {metrics.length > 1 ? (
          <Segmented options={metrics} value={metric.key} onChange={setMetricKey} />
        ) : (
          <Txt variant="label" color="textSecondary">
            {metric.label}
          </Txt>
        )}

        {metric.items.length >= 1 ? (
          <RangePicker value={range} onChange={setRangeKey} />
        ) : null}

        {items.length >= 1 ? (
          metric.kind === 'line' ? (
            <LineChart
              from={domain.from}
              to={domain.to}
              alignStart={range === 'all'}
              points={entries.map((e) => ({ date: e.date, value: e.value }))}
              selectedIndex={selectedIndex}
              onSelect={select}
              formatY={metric.formatAxis}
              color={colors.accent}
            />
          ) : (
            <BarChart
              from={domain.from}
              to={domain.to}
              alignStart={range === 'all'}
              bars={entries.map((e) => ({
                date: e.date,
                segments: metric.key === 'reps'
                  ? repSegments(e.point, colors, stacked)
                  : [{ value: e.value, fill: colors.accent }],
              }))}
              selectedIndex={selectedIndex}
              onSelect={select}
              formatY={metric.formatAxis}
            />
          )
        ) : (
          <Txt color="textSecondary">
            {metric.items.length === 0
              ? 'No workouts to chart yet'
              : `No workouts in ${rangePhrase(range)}`}
          </Txt>
        )}

        {stacked ? (
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: colors.accent }]} />
              <Txt variant="caption" color="textSecondary">
                Unassisted
              </Txt>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: colors.accentTint }]} />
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
              {grouping === 'session'
                ? selected.title
                : `${selected.title} · ${selected.sessions} ${selected.sessions === 1 ? 'workout' : 'workouts'}`}
            </Txt>
            <Txt variant="bodyStrong" tabular>
              {metric.formatValue(selected.point)}
            </Txt>
            {grouping === 'session' ? null : (
              <Txt variant="caption" color="textMuted">
                Average per workout
              </Txt>
            )}
          </View>
        ) : null}
      </Card>

      <Card>
        <Txt variant="heading">Exercise settings</Txt>
        <View style={styles.infoRow}>
          <View style={styles.infoText}>
            <Txt>How you log it</Txt>
            <Txt variant="caption" color="textSecondary">
              {exerciseType(exercise).hint}
            </Txt>
          </View>
          <Txt variant="bodyStrong">{exerciseType(exercise).title}</Txt>
        </View>
        <View style={styles.infoRow}>
          <View style={styles.infoText}>
            <Txt>Category</Txt>
            <Txt variant="caption" color="textSecondary">
              Where it appears in Exercises
            </Txt>
          </View>
          <Txt variant="bodyStrong">{categoryTitle(exercise.category)}</Txt>
        </View>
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
                <OpenArrow />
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  tileText: { flex: 1, gap: 2 },
  legend: { flexDirection: 'row', gap: spacing.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  detail: { gap: 2, minHeight: 40 },
  restControl: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  restValue: { minWidth: 96 },
  infoRow: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  infoText: { flex: 1, gap: 2 },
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
