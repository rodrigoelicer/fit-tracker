import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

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
import { buildMetrics, repSegments } from '@/components/stats/exercise-metrics';
import { buildBestMark } from '@/components/stats/exercise-tiles';
import { RangePicker } from '@/components/stats/range-picker';
import { RecordBadge } from '@/components/stats/record-badge';
import { categoryTitle, exerciseType } from '@/components/exercises/exercise-list';
import { Button, IconButton } from '@/components/ui/button';
import { Chips } from '@/components/ui/chips';
import { OpenArrow } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Toggle } from '@/components/ui/toggle';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
import { useQuery, useWrite } from '@/db/hooks';
import { adjustExerciseRest, getExercise, REST_SECONDS_MAX, updateExercise } from '@/db/repo';
import { recordMetricsFor } from '@/db/records';
import { getExerciseSeries, getExerciseSessionSets } from '@/db/stats';
import { formatDayAuto, todayIso } from '@/domain/dates';
import { formatClock, summarizeSets } from '@/domain/format';

export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exerciseId = Number(id);
  const { data } = useQuery(
    async (db) => {
      if (!Number.isInteger(exerciseId)) return null;
      const exercise = await getExercise(db, exerciseId);
      if (!exercise) return null;
      return {
        exercise,
        series: await getExerciseSeries(db, exerciseId),
        sessionSets: await getExerciseSessionSets(db, exerciseId),
      };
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  // La lista de sesiones muestra las últimas y se abre entera en el mismo lugar.
  const [showAll, setShowAll] = useState(false);

  if (data === undefined) return <Screen>{null}</Screen>;
  if (data === null) {
    return (
      <Screen>
        <Txt color="textSecondary">Exercise not found</Txt>
      </Screen>
    );
  }

  const { exercise, series, sessionSets } = data;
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

  const bestMark = buildBestMark(exercise, series, today);
  // De la más nueva a la más antigua.
  const sessions = [...series].reverse();
  const visibleSessions = showAll ? sessions : sessions.slice(0, VISIBLE_SESSIONS);

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: exercise.name,
          headerRight: () => (
            <IconButton
              icon="more_vert"
              label="Exercise settings"
              onPress={() => setSettingsOpen(true)}
            />
          ),
        }}
      />

      {bestMark ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${bestMark.label} ${bestMark.value}, ${bestMark.date}, open workout`}
          onPress={() =>
            router.push({ pathname: '/workout/[id]', params: { id: String(bestMark.workoutId) } })
          }
          style={({ pressed }) => [styles.hero, pressed && styles.pressed]}>
          <View style={styles.heroText}>
            <View style={styles.heroValue}>
              <Txt variant="display" tabular score>
                {bestMark.value}
              </Txt>
              <RecordBadge metric={recordMetricsFor(exercise)[0]} />
            </View>
            <Txt variant="caption" color="textMuted">
              {`${bestMark.label} · ${bestMark.date}`}
            </Txt>
          </View>
          <OpenArrow />
        </Pressable>
      ) : null}

      <View>
        <View style={[styles.chartHeader, { borderBottomColor: colors.border }]}>
          <View style={styles.metrics}>
            {metrics.length > 1 ? (
              <Chips options={metrics} value={metric.key} onChange={setMetricKey} label="Metric" />
            ) : (
              <Txt variant="label" color="textSecondary">
                {metric.label}
              </Txt>
            )}
          </View>
          {metric.items.length >= 1 ? <RangePicker value={range} onChange={setRangeKey} /> : null}
        </View>

        <View style={styles.chart}>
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
        </View>
      </View>

      {sessions.length > 0 ? (
        <View>
          <View style={styles.listHeader}>
            <Txt variant="heading">Workouts</Txt>
            <Txt variant="caption" color="textMuted">{`${sessions.length} in total`}</Txt>
          </View>
          {visibleSessions.map((point) => (
            <Pressable
              key={point.workoutId}
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: '/workout/[id]', params: { id: String(point.workoutId) } })
              }
              style={({ pressed }) => [
                styles.item,
                { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
                pressed && styles.pressed,
              ]}>
              <View style={styles.itemText}>
                <Txt variant="body">{formatDayAuto(point.date, today)}</Txt>
                <Txt variant="caption" color="textMuted">
                  {summarizeSets(sessionSets.get(point.workoutId) ?? [], exercise)}
                </Txt>
              </View>
              <OpenArrow />
            </Pressable>
          ))}
          {sessions.length > VISIBLE_SESSIONS && !showAll ? (
            <Button
              title="See all"
              variant="ghost"
              onPress={() => setShowAll(true)}
              style={styles.seeAll}
            />
          ) : null}
        </View>
      ) : null}

      <Sheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} title="Exercise settings">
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
          <Txt style={styles.infoText}>Category</Txt>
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
              <Toggle
                label="Uses weight"
                value={exercise.usesWeight}
                onValueChange={(usesWeight) => write((db) => updateExercise(db, exercise.id, { usesWeight }))}
              />
            </View>
            <View style={styles.settingRow}>
              <Txt>Uses resistance band</Txt>
              <Toggle
                label="Uses resistance band"
                value={exercise.usesBand}
                onValueChange={(usesBand) => write((db) => updateExercise(db, exercise.id, { usesBand }))}
              />
            </View>
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

/** Sesiones que se ven antes de tocar "See all". */
const VISIBLE_SESSIONS = 4;

const styles = StyleSheet.create({
  hero: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroText: { flex: 1 },
  heroValue: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  metrics: { flexShrink: 1 },
  chart: { gap: spacing.md, paddingTop: spacing.md },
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
  listHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  item: {
    minHeight: 56,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  itemText: { flex: 1 },
  seeAll: { alignSelf: 'flex-start', marginLeft: -spacing.lg },
  pressed: { opacity: 0.7 },
});
