import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { BarChart } from '@/components/charts/bar-chart';
import { LineChart } from '@/components/charts/line-chart';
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
import { formatDayShort } from '@/domain/dates';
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
  const sessions: Tile = { label: 'Sesiones', value: String(series.length) };
  const last = series[series.length - 1];

  if (exercise.kind === 'timed') {
    const best = maxOf(series.map((p) => p.bestDurationS));
    return [{ label: 'Mejor tiempo', value: best === null ? '–' : formatDuration(best) }, sessions];
  }
  if (exercise.kind === 'cardio') {
    const farthest = maxOf(series.map((p) => (p.distanceKm > 0 ? p.distanceKm : null)));
    const total = series.reduce((sum, p) => sum + p.distanceKm, 0);
    const paces = series.flatMap((p) => (p.paceSPerKm === null ? [] : [p.paceSPerKm]));
    const tiles: Tile[] = [
      { label: 'Más distancia', value: farthest === null ? '–' : formatDistance(farthest) },
      { label: 'Total', value: formatDistance(total) },
    ];
    if (paces.length) tiles.push({ label: 'Mejor ritmo', value: formatPace(Math.min(...paces)) });
    return [...tiles, sessions];
  }
  if (exercise.usesWeight) {
    const top = maxOf(series.map((p) => p.topWeightKg));
    const firstReached = series.find((p) => p.topWeightKg === top);
    return [
      {
        label: 'Peso máximo',
        value: top === null ? '–' : formatWeight(top),
        note: firstReached ? formatDayShort(firstReached.date) : undefined,
      },
      {
        label: 'Última sesión',
        value: last?.topWeightKg == null ? '–' : formatWeight(last.topWeightKg),
      },
      sessions,
    ];
  }
  const bestSet = maxOf(series.map((p) => p.bestReps));
  const bestSession = maxOf(series.map((p) => p.reps));
  return [
    { label: 'Mejor serie', value: bestSet === null ? '–' : formatNumber(bestSet) },
    { label: 'Más reps en una sesión', value: bestSession === null ? '–' : formatNumber(bestSession) },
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
  // Se guarda la sesión (no el índice) para que siga seleccionada al cambiar de métrica.
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<number | null>(null);

  if (data === undefined) return <Screen>{null}</Screen>;
  if (data === null) {
    return (
      <Screen>
        <Txt color="textSecondary">No se encontró el ejercicio</Txt>
      </Screen>
    );
  }

  const { exercise, series } = data;
  const metrics = buildMetrics(exercise, series);
  const metric = metrics.find((m) => m.key === metricKey) ?? metrics[0];
  const items = metric.items;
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
          <Txt color="textSecondary">Todavía no hay suficientes sesiones para un gráfico</Txt>
        )}

        {stacked ? (
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: colors.accent, borderColor: colors.accent }]} />
              <Txt variant="caption" color="textSecondary">
                Sin ayuda
              </Txt>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: colors.accentSoft, borderColor: colors.accent }]} />
              <Txt variant="caption" color="textSecondary">
                Con banda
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
              {formatDayShort(selected.point.date)}
            </Txt>
            <Txt variant="bodyStrong" tabular>
              {metric.formatValue(selected.point)}
            </Txt>
          </View>
        ) : null}
      </Card>

      <Card>
        <Txt variant="heading">Ajustes del ejercicio</Txt>
        <View style={styles.settingRow}>
          <Txt>Descanso</Txt>
          <View style={styles.restControl}>
            <IconButton
              icon="remove"
              label="Menos descanso"
              filled
              disabled={exercise.restSeconds <= 0}
              onPress={() => void write((db) => adjustExerciseRest(db, exercise.id, -30))}
            />
            <Txt variant="heading" tabular center style={styles.restValue}>
              {exercise.restSeconds > 0 ? formatClock(exercise.restSeconds) : 'Sin descanso'}
            </Txt>
            <IconButton
              icon="add"
              label="Más descanso"
              filled
              disabled={exercise.restSeconds >= REST_SECONDS_MAX}
              onPress={() => void write((db) => adjustExerciseRest(db, exercise.id, 30))}
            />
          </View>
        </View>
        {isStrength ? (
          <>
            <View style={styles.settingRow}>
              <Txt>Usa peso</Txt>
              <Switch
                accessibilityLabel="Usa peso"
                value={exercise.usesWeight}
                onValueChange={(usesWeight) => write((db) => updateExercise(db, exercise.id, { usesWeight }))}
                trackColor={{ true: colors.accent, false: colors.border }}
                thumbColor={colors.surface}
              />
            </View>
            <View style={styles.settingRow}>
              <Txt>Usa banda elástica</Txt>
              <Switch
                accessibilityLabel="Usa banda elástica"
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
          <Txt variant="heading">Sesiones recientes</Txt>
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
                  <Txt variant="bodyStrong">{formatDayShort(point.date)}</Txt>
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
