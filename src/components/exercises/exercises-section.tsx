import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { RecordBadge } from '@/components/stats/record-badge';
import { IconButton } from '@/components/ui/button';
import { OpenArrow } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { fontSize, spacing, touchTarget, useTheme } from '@/constants/theme';
import { useQuery } from '@/db/hooks';
import { listRecordEvents } from '@/db/records';
import { getLastSessionValues, listExerciseSummaries } from '@/db/stats';

import { filterExercises } from './exercise-list';
import { lastSessionValue, recentRecordMetrics } from './exercise-value';

/** Alto mínimo de una fila de la lista: un poco más que lo que se toca, para que respire. */
const ROW_HEIGHT = 52;

/**
 * La lista de ejercicios del tab Progress: todos en una sola lista plana, el último que se hizo
 * primero (los que nunca se han hecho, al final y por nombre), cada uno con el número principal de
 * su última sesión y, si batió un récord hace poco, la marca PR.
 */
export function ExercisesSection() {
  const router = useRouter();
  const { colors } = useTheme();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  // Todo en una sola consulta: un valor por ejercicio, no una consulta por fila.
  const { data } = useQuery(async (db) => ({
    summaries: await listExerciseSummaries(db, 'recent'),
    last: await getLastSessionValues(db),
    records: recentRecordMetrics(await listRecordEvents(db)),
  }));

  const rows = data ? filterExercises(data.summaries, query) : [];

  const toggleSearch = () => {
    // Cerrar la búsqueda también la borra: un filtro escondido dejaría la lista incompleta sin aviso.
    if (searching) setQuery('');
    setSearching(!searching);
  };

  return (
    <View>
      <View style={styles.header}>
        <Txt variant="heading">Exercises</Txt>
        <View style={styles.actions}>
          <IconButton
            icon={searching ? 'close' : 'search'}
            label={searching ? 'Close search' : 'Search exercises'}
            onPress={toggleSearch}
          />
          <IconButton icon="add" label="New exercise" onPress={() => router.push('/exercise/new')} />
        </View>
      </View>

      {searching ? (
        <TextInput
          accessibilityLabel="Search exercises"
          placeholder="Search exercises"
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.search, { color: colors.text, borderBottomColor: colors.border }]}
        />
      ) : null}

      {data !== undefined && rows.length === 0 ? (
        <Txt color="textSecondary" style={styles.empty}>
          {data.summaries.length === 0
            ? 'No exercises yet. Create one with +, or add it while you train.'
            : `No exercises match “${query.trim()}”.`}
        </Txt>
      ) : null}

      {rows.map(({ exercise }) => {
        const value = lastSessionValue(exercise, data?.last.get(exercise.id));
        const recordMetric = data?.records.get(exercise.id);
        return (
          <Pressable
            key={exercise.id}
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/exercise/[id]', params: { id: String(exercise.id) } })
            }
            style={({ pressed }) => [
              styles.row,
              { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
              pressed && styles.pressed,
            ]}>
            <View style={styles.name}>
              <Txt variant="body" numberOfLines={2} style={styles.nameText}>
                {exercise.name}
              </Txt>
              {recordMetric ? <RecordBadge metric={recordMetric} /> : null}
            </View>
            {value ? (
              <Txt variant="bodyStrong" tabular>
                {value}
              </Txt>
            ) : null}
            <OpenArrow />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row' },
  search: {
    minHeight: touchTarget,
    borderBottomWidth: StyleSheet.hairlineWidth,
    fontSize: fontSize.body,
    paddingHorizontal: 0,
  },
  empty: { paddingVertical: spacing.md },
  row: {
    minHeight: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  name: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nameText: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
});
