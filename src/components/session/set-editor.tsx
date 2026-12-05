import { useRef, useState } from 'react';
import { Keyboard, StyleSheet, View, type ViewInstance } from 'react-native';

import { Button, IconButton } from '@/components/ui/button';
import { notify } from '@/components/ui/dialog';
import { Stepper } from '@/components/ui/stepper';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, useTheme } from '@/constants/theme';
import type { Exercise, ExerciseKind, SetRow, SetValues } from '@/db/types';

import {
  allowsAddedWeight,
  canComplete,
  editorRows,
  toHalfReps,
  valuesToSave,
  type EditorField,
} from './session-logic';

const MISSING_VALUE: Record<ExerciseKind, string> = {
  strength: 'Enter the reps before marking it done.',
  timed: 'Enter the seconds before marking it done.',
  cardio: 'Enter the distance or the time before marking it done.',
};

export interface SetEditorProps {
  exercise: Exercise;
  /** Una serie planificada, o una hecha que se reabrió para corregirla (`set.done`). */
  set: SetRow;
  /** Número de la serie que se muestra (desde 1). */
  number: number;
  busy: boolean;
  onDone: (values: SetValues) => void;
  onDelete: () => void;
  /** Cierra sin guardar. Solo al corregir una serie hecha. */
  onCancel: () => void;
  /** Avisa cuando el editor ya tiene tamaño y posición en pantalla. */
  onLayoutReady?: (view: ViewInstance) => void;
}

/**
 * Editor de la serie actual. Guarda un borrador local con los valores de la serie; nada se escribe
 * hasta tocar "Hecho" (o "Guardar" al corregir). El padre le pone una `key` que cambia con los valores.
 */
export function SetEditor({
  exercise,
  set,
  number,
  busy,
  onDone,
  onDelete,
  onCancel,
  onLayoutReady,
}: SetEditorProps) {
  const { colors } = useTheme();
  const view = useRef<ViewInstance>(null);
  const correcting = set.done;
  const [draft, setDraft] = useState<SetValues>(() => ({
    weightKg: set.weightKg,
    reps: set.reps,
    bandReps: set.bandReps,
    durationS: set.durationS,
    distanceKm: set.distanceKm,
  }));

  // Copia del borrador para leerla en los toques sin esperar al siguiente render.
  const latest = useRef(draft);

  const update = (patch: SetValues) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
  };

  // Peso agregado (pull ups con lastre): cerrado salvo que la serie ya lo traiga, de la última vez o
  // porque se está corrigiendo. 'opening' = recién abierto con el botón, abre el teclado.
  const addedWeight = allowsAddedWeight(exercise);
  const [weightField, setWeightField] = useState<'closed' | 'open' | 'opening'>(() =>
    addedWeight && (set.weightKg ?? 0) > 0 ? 'open' : 'closed',
  );
  const removeWeight = () => {
    Keyboard.dismiss();
    update({ weightKg: null });
    setWeightField('closed');
  };

  // El Stepper informa cada tecla al instante: lo escrito ya está en el borrador aunque el teclado
  // siga abierto, así que se confirma de una.
  const pressDone = () => {
    const values = valuesToSave(exercise, latest.current);
    if (!canComplete(exercise.kind, values)) {
      notify('The set is incomplete', MISSING_VALUE[exercise.kind]);
      return;
    }
    Keyboard.dismiss();
    onDone(values);
  };

  const duration = draft.durationS ?? null;
  const minutes = duration === null ? null : Math.floor(duration / 60);
  const seconds = duration === null ? null : duration % 60;
  const setMinutes = (value: number) => {
    const current = latest.current.durationS ?? 0;
    update({ durationS: Math.round(value) * 60 + (current % 60) });
  };
  const setSeconds = (value: number) => {
    const current = latest.current.durationS ?? 0;
    update({ durationS: Math.floor(current / 60) * 60 + Math.round(value) });
  };

  const field = (name: EditorField): React.ReactNode => {
    switch (name) {
      case 'weight':
        return (
          <Stepper
            label="Weight"
            value={draft.weightKg ?? null}
            onChange={(value) => update({ weightKg: value })}
            // Vacío = peso corporal.
            onClear={() => update({ weightKg: null })}
            step={0.5}
            max={500}
            unit="kg"
            size="stretch"
          />
        );
      case 'reps':
        // Admite medias (10.5, de una sesión anterior o escrita); + y − van de a una entera.
        return (
          <Stepper
            label="Reps"
            value={draft.reps ?? null}
            onChange={(value) => update({ reps: toHalfReps(value) })}
            step={1}
            snapToStep
            max={1000}
            unit="reps"
            size="stretch"
          />
        );
      case 'band':
        return (
          <Stepper
            label="Reps with band"
            value={draft.bandReps ?? null}
            onChange={(value) => update({ bandReps: toHalfReps(value) })}
            onClear={() => update({ bandReps: null })}
            step={1}
            snapToStep
            max={1000}
            unit="with band"
            size="stretch"
          />
        );
      case 'added':
        // Cerrado es un botón centrado en su celda; abierto, el título con la X va arriba, en la
        // esquina. Un segundo toque rápido sobre el botón cae en el título, no en la X ni en "+".
        return weightField === 'closed' ? (
          <Button
            title="Added weight"
            icon="add"
            variant="ghost"
            onPress={() => setWeightField('opening')}
            style={styles.addWeight}
          />
        ) : (
          <>
            <View style={styles.weightHeader}>
              <Txt variant="caption" color="textSecondary" numberOfLines={1} style={styles.flex}>
                Added weight
              </Txt>
              <IconButton
                icon="close"
                label="Remove added weight"
                color="textMuted"
                size={SMALL_BUTTON}
                onPress={removeWeight}
              />
            </View>
            <Stepper
              label="Added weight"
              value={draft.weightKg ?? null}
              onChange={(value) => update({ weightKg: value })}
              // Vacío = sin peso agregado.
              onClear={() => update({ weightKg: null })}
              step={0.5}
              max={500}
              unit="kg"
              size="stretch"
              autoFocus={weightField === 'opening'}
            />
          </>
        );
      case 'duration':
        return (
          <Stepper
            label="Seconds"
            value={duration}
            onChange={(value) => update({ durationS: Math.round(value) })}
            step={5}
            max={3600}
            unit="s"
            size="stretch"
          />
        );
      case 'distance':
        return (
          <Stepper
            label="Distance"
            value={draft.distanceKm ?? null}
            onChange={(value) => update({ distanceKm: value })}
            onClear={() => update({ distanceKm: null })}
            step={0.1}
            max={500}
            unit="km"
            size="stretch"
          />
        );
      case 'minutes':
        return (
          <Stepper
            label="Minutes"
            value={minutes}
            onChange={setMinutes}
            step={1}
            max={1440}
            unit="min"
            size="stretch"
          />
        );
      case 'seconds':
        return (
          <Stepper
            label="Seconds"
            value={seconds}
            onChange={setSeconds}
            step={1}
            max={59}
            unit="s"
            size="stretch"
          />
        );
    }
  };

  return (
    <View
      ref={view}
      onLayout={() => {
        if (view.current) onLayoutReady?.(view.current);
      }}
      style={[styles.editor, { borderColor: colors.accent, backgroundColor: colors.surface }]}>
      <View style={styles.header}>
        <Txt variant="label" color="accent">
          {correcting ? `Edit set ${number}` : `Set ${number}`}
        </Txt>
        {/* Chico y en gris: el editor se abre bajo el dedo y "Quitar" no debe ser lo que más llama. */}
        <IconButton
          icon="delete"
          label="Remove set"
          color="textMuted"
          size={SMALL_BUTTON}
          onPress={onDelete}
        />
      </View>

      {editorRows(exercise).map((row) => (
        // Abajo alineados: si el peso agregado se abre con su título, los contadores siguen parejos.
        <View key={row.join('-')} style={styles.row}>
          {row.map((name) => (
            <View key={name} style={styles.cell}>
              {field(name)}
            </View>
          ))}
        </View>
      ))}

      {correcting ? (
        <View style={styles.actions}>
          <Button
            title="Cancel"
            variant="secondary"
            size="lg"
            disabled={busy}
            onPress={onCancel}
            style={styles.flex}
          />
          <Button
            title="Save"
            icon="check"
            size="lg"
            loading={busy}
            onPress={pressDone}
            style={styles.flex}
          />
        </View>
      ) : (
        <Button title="Done" icon="check" size="lg" loading={busy} onPress={pressDone} />
      )}
    </View>
  );
}

/** Botones chicos del editor (quitar la serie, quitar el peso): con el margen de toque llegan a 48. */
const SMALL_BUTTON = 36;

const styles = StyleSheet.create({
  // Sale un poco hacia los lados de la tabla, para que los contadores tengan más ancho.
  editor: {
    marginHorizontal: -spacing.sm,
    marginVertical: spacing.xs,
    borderWidth: 1.5,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: -spacing.xs,
  },
  // Entre los dos contadores, el + de uno y el − del otro: con poco espacio, entre series y con la
  // mano apurada, se tocaba el del lado.
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.lg,
  },
  cell: { flex: 1, minWidth: 0 },
  addWeight: { alignSelf: 'center', paddingHorizontal: spacing.sm },
  weightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
