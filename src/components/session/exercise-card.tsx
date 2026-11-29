import { useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { RecordBadge } from '@/components/stats/record-badge';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import { useWrite } from '@/db/hooks';
import type { ExerciseBests } from '@/db/records';
import { adjustExerciseRest, removeWorkoutExercise, REST_SECONDS_MAX } from '@/db/repo';
import type { SetRow, SetValues, WorkoutExerciseDetail } from '@/db/types';
import { formatClock, formatSet } from '@/domain/format';

import { recordMarks, setKey } from './session-logic';
import { SetEditor } from './set-editor';

const REST_STEP = 30;

export interface ExerciseCardProps {
  entry: WorkoutExerciseDetail;
  /** Resumen de la última vez, en la notación del usuario. */
  lastTime: string | null;
  /** Mejores valores del ejercicio antes de esta sesión, para marcar récords. */
  bests: ExerciseBests | null;
  /** La única serie con editor abierto en toda la pantalla (planificada, o hecha si se reabrió). */
  focusedSetId: number | null;
  busy: boolean;
  /** Toque en una fila: una planificada pasa a ser la actual; una hecha se abre para corregirla. */
  onSelectSet: (set: SetRow) => void;
  onConfirmSet: (entry: WorkoutExerciseDetail, set: SetRow, values: SetValues) => void;
  onCancelEdit: () => void;
  onAddSet: (entry: WorkoutExerciseDetail) => void;
  onRemoveSet: (set: SetRow) => void;
  onEditorLayout: (setId: number, view: ViewInstance) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function ExerciseCard({
  entry,
  lastTime,
  bests,
  focusedSetId,
  busy,
  onSelectSet,
  onConfirmSet,
  onCancelEdit,
  onAddSet,
  onRemoveSet,
  onEditorLayout,
}: ExerciseCardProps) {
  const { colors } = useTheme();
  const write = useWrite();
  const [menuOpen, setMenuOpen] = useState(false);
  const { exercise } = entry;
  const records = recordMarks(entry, bests);

  // Se suma en la base, no sobre el valor que se ve: varios toques seguidos no se pisan.
  const changeRest = async (delta: number) => {
    try {
      await write((db) => adjustExerciseRest(db, exercise.id, delta));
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
          disabled={exercise.restSeconds >= REST_SECONDS_MAX}
          onPress={() => void changeRest(REST_STEP)}
        />
      </View>

      <View style={styles.sets}>
        {entry.sets.map((set, index) => {
          const number = index + 1;
          if (set.id === focusedSetId) {
            return (
              <SetEditor
                key={setKey(set)}
                exercise={exercise}
                set={set}
                number={number}
                busy={busy}
                onDone={(values) => onConfirmSet(entry, set, values)}
                onDelete={() => onRemoveSet(set)}
                onCancel={onCancelEdit}
                onLayoutReady={(view) => onEditorLayout(set.id, view)}
              />
            );
          }
          if (set.done) {
            const text = formatSet(set, exercise) || '–';
            const record = records.get(set.id);
            return (
              <Pressable
                key={set.id}
                accessibilityRole="button"
                accessibilityLabel={`Serie ${number} hecha: ${text}${record ? ', récord' : ''}. Toca para corregirla.`}
                onPress={() => onSelectSet(set)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <Txt variant="label" color="textSecondary" tabular style={styles.index}>
                  {number}
                </Txt>
                <Txt variant="bodyStrong" style={styles.flex}>
                  {text}
                </Txt>
                {record ? <RecordBadge metric={record} compact /> : null}
                <Icon name="check" size={22} color="positive" />
              </Pressable>
            );
          }
          const planned = formatSet(set, exercise) || '–';
          return (
            <Pressable
              key={set.id}
              accessibilityRole="button"
              accessibilityLabel={`Serie ${number} planificada: ${planned}. Toca para hacerla ahora.`}
              onPress={() => onSelectSet(set)}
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
        onPress={() => onAddSet(entry)}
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
