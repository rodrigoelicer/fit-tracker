import { useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { RecordBadge } from '@/components/stats/record-badge';
import { Button, IconButton } from '@/components/ui/button';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { SetTableHeader, SetTableRow } from '@/components/ui/set-table';
import { Sheet, SheetAction } from '@/components/ui/sheet';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
import { useWrite } from '@/db/hooks';
import type { ExerciseBests } from '@/db/records';
import { adjustExerciseRest, removeWorkoutExercise, REST_SECONDS_MAX } from '@/db/repo';
import type { SetRow, SetValues, WorkoutExerciseDetail } from '@/db/types';
import { formatClock, formatSet } from '@/domain/format';

import {
  collapsedCaption,
  exerciseStatus,
  headerAction,
  isExerciseOpen,
  recordMarks,
  restText,
  setKey,
} from './session-logic';
import { setColumns } from './set-columns';
import { SetEditor } from './set-editor';

const REST_STEP = 30;

export interface ExerciseCardProps {
  entry: WorkoutExerciseDetail;
  /** Mejores valores del ejercicio antes de esta sesión, para marcar récords. */
  bests: ExerciseBests | null;
  /** La única serie con editor abierto en toda la pantalla (planificada, o hecha si se reabrió). */
  focusedSetId: number | null;
  busy: boolean;
  /** El usuario lo abrió tocando su nombre (ver `isExerciseOpen` y `headerAction`). */
  openedByHand: boolean;
  /** Abre o cierra a mano el ejercicio (id de workout_exercises), sin mover el editor. */
  onToggleOpen: (entryId: number) => void;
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

/**
 * Un ejercicio de la sesión, sin tarjeta: secciones separadas por una línea fina. Abierto muestra la
 * tabla de series con el editor en la serie actual; cerrado, una línea con cómo va.
 */
export function ExerciseCard({
  entry,
  bests,
  focusedSetId,
  busy,
  openedByHand,
  onToggleOpen,
  onSelectSet,
  onConfirmSet,
  onCancelEdit,
  onAddSet,
  onRemoveSet,
  onEditorLayout,
}: ExerciseCardProps) {
  const { colors } = useTheme();
  const write = useWrite();
  const [sheetOpen, setSheetOpen] = useState(false);
  const { exercise } = entry;

  // Se suma en la base, no sobre el valor que se ve: varios toques seguidos no se pisan.
  const changeRest = async (delta: number) => {
    try {
      await write((db) => adjustExerciseRest(db, exercise.id, delta));
    } catch (error) {
      notify("Couldn't change the rest time", errorMessage(error));
    }
  };

  const removeExercise = async () => {
    const ok = await confirmAsync({
      title: `Remove ${exercise.name}`,
      message: 'Its sets in this workout will be deleted.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    try {
      await write((db) => removeWorkoutExercise(db, entry.id));
    } catch (error) {
      notify("Couldn't remove the exercise", errorMessage(error));
    }
  };

  const section = [styles.section, { borderBottomColor: colors.border }];
  const expanded = isExerciseOpen(entry, focusedSetId, openedByHand);
  // Un ejercicio pendiente se toca para hacerlo (como tocar su primera fila); uno terminado, para
  // revisarlo. El que tiene el editor no se cierra.
  const action = headerAction(entry, focusedSetId, openedByHand);
  const onHeaderPress =
    action.type === 'focus'
      ? () => onSelectSet(action.set)
      : action.type === 'toggle'
        ? () => onToggleOpen(entry.id)
        : undefined;

  if (!expanded) {
    const done = exerciseStatus(entry) === 'done';
    const caption = collapsedCaption(entry);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${exercise.name}${entry.label ? `, ${entry.label}` : ''}. ${caption}`}
        disabled={!onHeaderPress}
        onPress={onHeaderPress}
        style={({ pressed }) => [section, styles.collapsed, pressed && styles.pressed]}>
        <View style={styles.nameRow}>
          {done ? <Icon name="check" size={CHECK_SIZE} color="accent" /> : null}
          <Txt
            variant="bodyStrong"
            color={done ? 'textSecondary' : 'text'}
            numberOfLines={1}
            style={styles.flex}>
            {exercise.name}
            {entry.label ? (
              <Txt variant="label" color="textMuted">
                {` · ${entry.label}`}
              </Txt>
            ) : null}
          </Txt>
        </View>
        {caption ? (
          <Txt
            variant="caption"
            color="textMuted"
            numberOfLines={2}
            // Bajo el nombre, no bajo el ✓.
            style={done && styles.afterCheck}>
            {caption}
          </Txt>
        ) : null}
      </Pressable>
    );
  }

  const columns = setColumns(exercise, entry.sets);
  const records = recordMarks(entry, bests);
  const rest = restText(exercise.restSeconds);
  const title = (
    <>
      <Txt variant="heading">{exercise.name}</Txt>
      {entry.label ? (
        <Txt variant="label" color="textSecondary">
          {entry.label}
        </Txt>
      ) : null}
    </>
  );

  return (
    <View style={[section, styles.expanded]}>
      <View style={styles.header}>
        {onHeaderPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${exercise.name}. Hide its sets`}
            onPress={onHeaderPress}
            style={({ pressed }) => [styles.title, pressed && styles.pressed]}>
            {title}
          </Pressable>
        ) : (
          <View style={styles.title}>{title}</View>
        )}
        {/* El descanso se lee aquí y se cambia en la hoja, con lo demás que se usa poco. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${rest}. Change it`}
          hitSlop={{ top: 4, bottom: 4, left: 8, right: 0 }}
          onPress={() => setSheetOpen(true)}
          style={({ pressed }) => [styles.rest, pressed && styles.pressed]}>
          <Txt variant="label" color="textSecondary" tabular>
            {rest}
          </Txt>
        </Pressable>
        <IconButton
          icon="more_vert"
          label={`${exercise.name} options`}
          color="textSecondary"
          onPress={() => setSheetOpen(true)}
        />
      </View>

      {entry.sets.length > 0 ? (
        <View>
          <SetTableHeader columns={columns} />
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
            const text = formatSet(set, exercise) || '–';
            const record = set.done ? records.get(set.id) : undefined;
            return (
              <SetTableRow
                key={set.id}
                number={number}
                set={set}
                columns={columns}
                done={set.done}
                trailing={
                  set.done ? (
                    <>
                      {record ? <RecordBadge metric={record} /> : null}
                      <Icon name="check" size={CHECK_SIZE} color="accent" />
                    </>
                  ) : null
                }
                onPress={() => onSelectSet(set)}
                // Quitar una serie es raro: va en mantener presionado, lejos del toque de siempre.
                onLongPress={() => onRemoveSet(set)}
                accessibilityLabel={
                  set.done
                    ? `Set ${number} done: ${text}${record ? ', record' : ''}. Tap to edit it, hold to remove it.`
                    : `Set ${number} planned: ${text}. Tap to do it now, hold to remove it.`
                }
              />
            );
          })}
        </View>
      ) : null}

      <Button
        title="Set"
        icon="add"
        variant="ghost"
        onPress={() => onAddSet(entry)}
        style={styles.inlineAction}
      />

      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={exercise.name}>
        <View style={styles.restAdjuster}>
          <Txt variant="bodyStrong" style={styles.flex}>
            Rest between sets
          </Txt>
          <IconButton
            icon="remove"
            label="Less rest"
            filled
            disabled={exercise.restSeconds <= 0}
            onPress={() => void changeRest(-REST_STEP)}
          />
          <Txt variant="heading" tabular center style={styles.restValue}>
            {exercise.restSeconds > 0 ? formatClock(exercise.restSeconds) : 'Off'}
          </Txt>
          <IconButton
            icon="add"
            label="More rest"
            filled
            disabled={exercise.restSeconds >= REST_SECONDS_MAX}
            onPress={() => void changeRest(REST_STEP)}
          />
        </View>
        <SheetAction
          title="Remove exercise"
          icon="delete"
          destructive
          onPress={() => {
            // La hoja se cierra antes de preguntar: la confirmación no queda detrás de ella.
            setSheetOpen(false);
            void removeExercise();
          }}
        />
      </Sheet>
    </View>
  );
}

const CHECK_SIZE = 18;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  section: { borderBottomWidth: StyleSheet.hairlineWidth },
  collapsed: {
    minHeight: touchTarget + spacing.sm,
    justifyContent: 'center',
    paddingVertical: spacing.md,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  afterCheck: { paddingLeft: CHECK_SIZE + spacing.sm },
  expanded: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  title: { flex: 1, minHeight: touchTarget, justifyContent: 'center' },
  rest: { minHeight: touchTarget, justifyContent: 'center' },
  // Alineado con la tabla, sin el relleno del botón.
  inlineAction: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  restAdjuster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget + spacing.sm,
  },
  restValue: { minWidth: 64 },
});
