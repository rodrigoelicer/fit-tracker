import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import {
  EXERCISE_SORTS,
  groupExercises,
  sortExercises,
  summaryCaption,
  type ExerciseSort,
} from '@/components/exercises/exercise-list';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chips } from '@/components/ui/chips';
import { GroupRow } from '@/components/ui/group-row';
import { OpenArrow } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { fontSize, radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import { useQuery } from '@/db/hooks';
import { listExerciseSummaries } from '@/db/stats';
import type { ExerciseCategory } from '@/db/types';

export default function ExercisesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  // Por defecto, los más hechos primero.
  const [sort, setSort] = useState<ExerciseSort>('count');
  // Las categorías parten cerradas, igual que los años del historial.
  const [expanded, setExpanded] = useState<ReadonlySet<ExerciseCategory>>(new Set());
  const { data } = useQuery((db) => listExerciseSummaries(db, 'name'));
  const groups = groupExercises(sortExercises(data ?? [], sort), query);
  // Al buscar se abren todas: un resultado escondido en una categoría cerrada no sirve.
  const searching = query.trim().length > 0;

  const toggle = (category: ExerciseCategory) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(category)) next.add(category);
      return next;
    });

  return (
    <Screen
      title="Exercises"
      titleRight={
        <Button title="New" icon="add" variant="secondary" onPress={() => router.push('/exercise/new')} />
      }>
      <TextInput
        accessibilityLabel="Search exercises"
        placeholder="Search exercises"
        placeholderTextColor={colors.textMuted}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
        style={[
          styles.search,
          { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      />
      <Chips options={EXERCISE_SORTS} value={sort} onChange={setSort} label="Sort by" />

      {data !== undefined && groups.length === 0 ? (
        <Txt color="textSecondary">
          {data.length === 0
            ? 'No exercises yet. Create one with New, or add it while you train.'
            : `No exercises match “${query.trim()}”.`}
        </Txt>
      ) : null}

      {groups.map((group) => {
        const open = searching || expanded.has(group.category);
        return (
          <View key={group.category} style={styles.group}>
            <GroupRow
              title={group.title}
              caption={`${group.items.length} ${group.items.length === 1 ? 'exercise' : 'exercises'}`}
              expanded={open}
              onPress={() => toggle(group.category)}
            />
            {open ? (
              <Card style={styles.list}>
                {group.items.map((summary, i) => (
                  <Pressable
                    key={summary.exercise.id}
                    accessibilityRole="button"
                    onPress={() =>
                      router.push({
                        pathname: '/exercise/[id]',
                        params: { id: String(summary.exercise.id) },
                      })
                    }
                    style={({ pressed }) => [
                      styles.item,
                      i > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: colors.border,
                      },
                      pressed && styles.pressed,
                    ]}>
                    <View style={styles.itemText}>
                      <Txt variant="bodyStrong">{summary.exercise.name}</Txt>
                      <Txt variant="caption" color="textSecondary">
                        {summaryCaption(summary)}
                      </Txt>
                    </View>
                    <OpenArrow />
                  </Pressable>
                ))}
              </Card>
            ) : null}
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    minHeight: touchTarget,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.body,
  },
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
