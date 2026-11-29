import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ConsistencyHeatmap } from '@/components/stats/consistency-heatmap';
import { MonthCard } from '@/components/stats/month-card';
import { RecentRecords } from '@/components/stats/recent-records';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { spacing, useTheme } from '@/constants/theme';
import { useQuery } from '@/db/hooks';
import { listExerciseSummaries, type ExerciseSummary } from '@/db/stats';
import type { ExerciseCategory } from '@/db/types';
import { formatDayShort, todayIso } from '@/domain/dates';

const GROUPS: { category: ExerciseCategory; title: string }[] = [
  { category: 'fuerza', title: 'Fuerza' },
  { category: 'calistenia', title: 'Calistenia' },
  { category: 'cardio', title: 'Cardio' },
];

export default function ProgressScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [month, setMonth] = useState(todayIso());
  const { data } = useQuery((db) => listExerciseSummaries(db));
  const withHistory = (data ?? []).filter((s) => s.sessions > 0);

  const open = (summary: ExerciseSummary) =>
    router.push({ pathname: '/exercise/[id]', params: { id: String(summary.exercise.id) } });

  return (
    <Screen title="Progreso">
      <MonthCard month={month} onChangeMonth={setMonth} />
      <ConsistencyHeatmap />
      <RecentRecords />
      <Txt variant="heading">Ejercicios</Txt>
      {data !== undefined && withHistory.length === 0 ? (
        <Txt color="textSecondary">
          Todavía no hay ejercicios con historial. Cuando registres una sesión, aparecerá aquí.
        </Txt>
      ) : null}
      {GROUPS.map(({ category, title }) => {
        const items = withHistory.filter((s) => s.exercise.category === category);
        if (items.length === 0) return null;
        return (
          <View key={category} style={styles.group}>
            <Txt variant="label" color="textSecondary">
              {title}
            </Txt>
            <Card style={styles.list}>
              {items.map((summary, i) => (
                <Pressable
                  key={summary.exercise.id}
                  accessibilityRole="button"
                  onPress={() => open(summary)}
                  style={({ pressed }) => [
                    styles.item,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.itemText}>
                    <Txt variant="bodyStrong">{summary.exercise.name}</Txt>
                    <Txt variant="caption" color="textSecondary">
                      {`${summary.sessions} ${summary.sessions === 1 ? 'sesión' : 'sesiones'}` +
                        (summary.lastDate ? ` · última ${formatDayShort(summary.lastDate)}` : '')}
                    </Txt>
                  </View>
                  <Icon name="chevron_right" color="textMuted" />
                </Pressable>
              ))}
            </Card>
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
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
