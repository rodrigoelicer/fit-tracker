import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import {
  cleanExerciseName,
  findSameName,
  NEW_EXERCISE_TYPES,
} from '@/components/exercises/exercise-list';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { notify } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { fontSize, radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import { useQuery, useWrite } from '@/db/hooks';
import { createExercise, listExercises } from '@/db/repo';
import { defaultRestSeconds } from '@/domain/catalog';

export default function NewExerciseScreen() {
  const router = useRouter();
  const write = useWrite();
  const { colors } = useTheme();
  const { data: exercises } = useQuery((db) => listExercises(db));

  const [text, setText] = useState('');
  const [typeIndex, setTypeIndex] = useState<number | null>(null);
  // Evita crear dos veces con un doble toque; queda puesto mientras la pantalla se reemplaza.
  const saving = useRef(false);

  const name = cleanExerciseName(text);
  const sameName = findSameName(name, (exercises ?? []).map((exercise) => exercise.name));
  const type = typeIndex === null ? null : NEW_EXERCISE_TYPES[typeIndex];
  const ready = exercises !== undefined && name.length > 0 && !sameName && type !== null;

  const create = async () => {
    if (!type || !ready || saving.current) return;
    saving.current = true;
    try {
      const exercise = await write((db) =>
        createExercise(db, { ...type.input, name, restSeconds: defaultRestSeconds(type.input.kind) }),
      );
      // Queda en la pantalla del ejercicio, donde se ajustan el descanso y la banda.
      router.replace({ pathname: '/exercise/[id]', params: { id: String(exercise.id) } });
    } catch (error) {
      saving.current = false;
      notify("Couldn't create the exercise", error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Screen
      footer={<Button title="Create exercise" size="lg" disabled={!ready} onPress={() => void create()} />}>
      <View style={styles.field}>
        <Txt variant="label" color="textSecondary">
          Name
        </Txt>
        <TextInput
          autoFocus
          accessibilityLabel="Exercise name"
          placeholder="For example, Cable row"
          placeholderTextColor={colors.textMuted}
          value={text}
          onChangeText={setText}
          autoCorrect={false}
          autoCapitalize="sentences"
          returnKeyType="done"
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        />
        {sameName ? (
          <Txt variant="caption" color="negative">
            {`You already have “${sameName}”.`}
          </Txt>
        ) : null}
      </View>

      <View style={styles.field}>
        <Txt variant="label" color="textSecondary">
          How do you log it?
        </Txt>
        <Card style={styles.list}>
          {NEW_EXERCISE_TYPES.map((option, i) => {
            const selected = i === typeIndex;
            return (
              <Pressable
                key={option.title}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setTypeIndex(i)}
                style={({ pressed }) => [
                  styles.item,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                  pressed && styles.pressed,
                ]}>
                <Icon
                  name={selected ? 'radio_button_checked' : 'radio_button_unchecked'}
                  color={selected ? 'accent' : 'textMuted'}
                />
                <View style={styles.itemText}>
                  <Txt variant="bodyStrong">{option.title}</Txt>
                  <Txt variant="caption" color="textSecondary">
                    {option.hint}
                  </Txt>
                </View>
              </Pressable>
            );
          })}
        </Card>
        <Txt variant="caption" color="textSecondary">
          The rest time and the resistance band option can be changed afterwards on the exercise
          page.
        </Txt>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  input: {
    minHeight: touchTarget,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.body,
  },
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
