import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { groupExercises, summaryCaption } from '@/components/exercises/exercise-list';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { fontSize, radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import { useQuery } from '@/db/hooks';
import { listExerciseSummaries } from '@/db/stats';

export default function ExercisesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  // Por nombre, no por fecha: así cada ejercicio queda siempre en el mismo lugar de su grupo.
  const { data } = useQuery((db) => listExerciseSummaries(db, 'name'));
  const groups = groupExercises(data ?? [], query);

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

      {data !== undefined && groups.length === 0 ? (
        <Txt color="textSecondary">
          {data.length === 0
            ? 'No exercises yet. Create one with New, or add it while you train.'
            : `No exercises match “${query.trim()}”.`}
        </Txt>
      ) : null}

      {groups.map((group) => (
        <View key={group.category} style={styles.group}>
          <Txt variant="label" color="textSecondary">
            {group.title}
          </Txt>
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
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                  pressed && styles.pressed,
                ]}>
                <View style={styles.itemText}>
                  <Txt variant="bodyStrong">{summary.exercise.name}</Txt>
                  <Txt variant="caption" color="textSecondary">
                    {summaryCaption(summary)}
                  </Txt>
                </View>
                <Icon name="chevron_right" color="textMuted" />
              </Pressable>
            ))}
          </Card>
        </View>
      ))}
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
