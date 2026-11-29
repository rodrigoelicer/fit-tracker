import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import { useWrite } from '@/db/hooks';
import { deleteSet, removeWorkoutExercise, updateExercise } from '@/db/repo';
import { addPlannedSet } from '@/db/session';
import type { SetRow, SetValues, WorkoutExerciseDetail } from '@/db/types';
import { formatClock, formatSet } from '@/domain/format';

import { setKey } from './session-logic';
import { SetEditor } from './set-editor';

const REST_STEP = 30;
const REST_MAX = 600;

export interface ExerciseCardProps {
  entry: WorkoutExerciseDetail;
  /** Resumen de la última vez, en la notación del usuario. */
  lastTime: string | null;
  /** La única serie con editor abierto en toda la pantalla. */
  focusedSetId: number | null;
  busy: boolean;
  onFocusSet: (setId: number) => void;
  onCompleteSet: (entry: WorkoutExerciseDetail, set: SetRow, values: SetValues) => void;
  onReopenSet: (set: SetRow) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function ExerciseCard({
  entry,
  lastTime,
  focusedSetId,
  busy,
  onFocusSet,
  onCompleteSet,
  onReopenSet,
}: ExerciseCardProps) {
  const { colors } = useTheme();
  const write = useWrite();
  const [menuOpen, setMenuOpen] = useState(false);
  const { exercise } = entry;

  const changeRest = async (delta: number) => {
    const next = Math.min(REST_MAX, Math.max(0, exercise.restSeconds + delta));
    if (next === exercise.restSeconds) return;
    try {
      await write((db) => updateExercise(db, exercise.id, { restSeconds: next }));
    } catch (error) {
      notify('No se pudo cambiar el descanso', errorMessage(error));
    }
  };

  const removeExercise = async () => {
    const ok = await confirmAsync({
      title: `Quitar ${exercise.name}`,
      message: 'Se borran sus series de esta sesión.',
      confirmLabel: 'Quitar',
      destructive: true,
    });
    if (!ok) return;
    try {
      await write((db) => removeWorkoutExercise(db, entry.id));
    } catch (error) {
      notify('No se pudo quitar el ejercicio', errorMessage(error));
    }
  };

  const addSet = async () => {
    try {
      const id = await write((db) => addPlannedSet(db, entry.id));
      onFocusSet(id);
    } catch (error) {
      notify('No se pudo agregar la serie', errorMessage(error));
    }
  };

  const removeSet = async (set: SetRow) => {
    try {
      await write((db) => deleteSet(db, set.id));
    } catch (error) {
      notify('No se pudo quitar la serie', errorMessage(error));
    }
  };

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Txt variant="heading">{exercise.name}</Txt>
          {entry.label ? (
            <Txt variant="label" color="textSecondary">
              {entry.label}
            </Txt>
          ) : null}
          {lastTime ? (
            <Txt variant="caption" color="textSecondary">
              Última vez: {lastTime}
            </Txt>
          ) : null}
        </View>
        <IconButton
          icon="more_vert"
          label="Más opciones"
          color="textSecondary"
          onPress={() => setMenuOpen((open) => !open)}
        />
      </View>

      {menuOpen ? (
        <View style={styles.menu}>
          <Button
            title="Quitar ejercicio"
            variant="danger"
            icon="delete"
            onPress={() => {
              setMenuOpen(false);
              void removeExercise();
            }}
          />
        </View>
      ) : null}

      <View style={styles.restRow}>
        <Icon name="timer" size={20} color="textSecondary" />
        <Txt variant="label" color="textSecondary" tabular style={styles.flex}>
          {exercise.restSeconds > 0 ? `Descanso ${formatClock(exercise.restSeconds)}` : 'Sin descanso'}
        </Txt>
        <IconButton
          icon="remove"
          label="Menos descanso"
          filled
          disabled={exercise.restSeconds <= 0}
          onPress={() => void changeRest(-REST_STEP)}
        />
        <IconButton
          icon="add"
          label="Más descanso"
          filled
          disabled={exercise.restSeconds >= REST_MAX}
          onPress={() => void changeRest(REST_STEP)}
        />
      </View>

      <View style={styles.sets}>
        {entry.sets.map((set, index) => {
          const number = index + 1;
          if (set.done) {
            const text = formatSet(set, exercise) || '–';
            return (
              <Pressable
                key={set.id}
                accessibilityRole="button"
                accessibilityLabel={`Serie ${number} hecha: ${text}. Toca para corregirla.`}
                onPress={() => onReopenSet(set)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <Txt variant="label" color="textSecondary" tabular style={styles.index}>
                  {number}
                </Txt>
                <Txt variant="bodyStrong" style={styles.flex}>
                  {text}
                </Txt>
                <Icon name="check" size={22} color="positive" />
              </Pressable>
            );
          }
          if (set.id === focusedSetId) {
            return (
              <SetEditor
                key={setKey(set)}
                exercise={exercise}
                set={set}
                number={number}
                busy={busy}
                onDone={(values) => onCompleteSet(entry, set, values)}
                onDelete={() => void removeSet(set)}
              />
            );
          }
          const planned = formatSet(set, exercise) || '–';
          return (
            <Pressable
              key={set.id}
              accessibilityRole="button"
              accessibilityLabel={`Serie ${number} planificada: ${planned}. Toca para hacerla ahora.`}
              onPress={() => onFocusSet(set.id)}
              style={({ pressed }) => [
                styles.row,
                styles.plannedRow,
                { borderColor: colors.border },
                pressed && styles.pressed,
              ]}>
              <Txt variant="label" color="textMuted" tabular style={styles.index}>
                {number}
              </Txt>
              <Txt color="textMuted" style={styles.flex}>
                {planned}
              </Txt>
            </Pressable>
          );
        })}
      </View>

      <Button
        title="Serie"
        icon="add"
        variant="ghost"
        onPress={() => void addSet()}
        style={styles.addSet}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  menu: { alignItems: 'flex-start' },
  restRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sets: { gap: spacing.xs },
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  plannedRow: {
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
  },
  index: { width: 20, textAlign: 'center' },
  pressed: { opacity: 0.6 },
  addSet: { alignSelf: 'flex-start' },
});
