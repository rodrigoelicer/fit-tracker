import { useRef, useState } from 'react';
import { Keyboard, StyleSheet, View, type ViewInstance } from 'react-native';

import { Button, IconButton } from '@/components/ui/button';
import { notify } from '@/components/ui/dialog';
import { Stepper } from '@/components/ui/stepper';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, useTheme } from '@/constants/theme';
import type { Exercise, ExerciseKind, SetRow, SetValues } from '@/db/types';

import { allowsAddedWeight, canComplete, toHalfReps, valuesToSave } from './session-logic';

const MISSING_VALUE: Record<ExerciseKind, string> = {
  strength: 'Anota las repeticiones antes de marcarla como hecha.',
  timed: 'Anota los segundos antes de marcarla como hecha.',
  cardio: 'Anota la distancia o el tiempo antes de marcarla como hecha.',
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
      notify('Falta anotar la serie', MISSING_VALUE[exercise.kind]);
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

  // El botón y la fila del título ocupan el mismo alto y el botón va al centro, lejos de la X: un
  // segundo toque rápido no cae sobre "Quitar", ni al cerrar sobre "Hecho".
  const addedWeightField = !addedWeight ? null : weightField === 'closed' ? (
    <Button
      title="Agregar peso"
      icon="add"
      variant="ghost"
      onPress={() => setWeightField('opening')}
      style={styles.addWeight}
    />
  ) : (
    <View>
      <View style={styles.weightHeader}>
        <Txt variant="label" color="textSecondary">
          Peso agregado
        </Txt>
        <IconButton
          icon="close"
          label="Quitar peso agregado"
          color="textSecondary"
          onPress={removeWeight}
        />
      </View>
      <View style={styles.field}>
        <Stepper
          label="Peso agregado"
          value={draft.weightKg ?? null}
          onChange={(value) => update({ weightKg: value })}
          // Vacío = sin peso agregado.
          onClear={() => update({ weightKg: null })}
          step={0.5}
          max={500}
          unit="kg"
          size="md"
          autoFocus={weightField === 'opening'}
        />
      </View>
    </View>
  );

  return (
    <View
      ref={view}
      onLayout={() => {
        if (view.current) onLayoutReady?.(view.current);
      }}
      style={[styles.editor, { borderColor: colors.accent, backgroundColor: colors.surface }]}>
      <View style={styles.header}>
        <Txt variant="label" color="accent">
          {correcting ? `Corregir serie ${number}` : `Serie ${number}`}
        </Txt>
        <Button title="Quitar serie" variant="danger" icon="delete" onPress={onDelete} />
      </View>

      {exercise.kind === 'strength' ? (
        <>
          {exercise.usesWeight ? (
            <View style={styles.field}>
              <Stepper
                label="Peso"
                value={draft.weightKg ?? null}
                onChange={(value) => update({ weightKg: value })}
                // Vacío = peso corporal.
                onClear={() => update({ weightKg: null })}
                step={0.5}
                max={500}
                unit="kg"
                size="lg"
              />
            </View>
          ) : null}
          {/* Admite medias (10.5, de una sesión anterior o escrita); + y − van de a una entera. */}
          <View style={styles.field}>
            <Stepper
              label="Repeticiones"
              value={draft.reps ?? null}
              onChange={(value) => update({ reps: toHalfReps(value) })}
              step={1}
              snapToStep
              max={1000}
              unit="reps"
              size="lg"
            />
          </View>
          {exercise.usesBand ? (
            <View style={styles.field}>
              <Stepper
                label="Repeticiones con banda"
                value={draft.bandReps ?? null}
                onChange={(value) => update({ bandReps: toHalfReps(value) })}
                onClear={() => update({ bandReps: null })}
                step={1}
                snapToStep
                max={1000}
                unit="con banda"
                size="md"
              />
            </View>
          ) : null}
          {addedWeightField}
        </>
      ) : null}

      {exercise.kind === 'timed' ? (
        <>
          <View style={styles.field}>
            <Stepper
              label="Segundos"
              value={duration}
              onChange={(value) => update({ durationS: Math.round(value) })}
              step={5}
              max={3600}
              unit="s"
              size="lg"
            />
          </View>
          {addedWeightField}
        </>
      ) : null}

      {exercise.kind === 'cardio' ? (
        <>
          <View style={styles.field}>
            <Stepper
              label="Distancia"
              value={draft.distanceKm ?? null}
              onChange={(value) => update({ distanceKm: value })}
              onClear={() => update({ distanceKm: null })}
              step={0.1}
              max={500}
              unit="km"
              size="lg"
            />
          </View>
          <View style={styles.field}>
            <Stepper
              label="Minutos"
              value={minutes}
              onChange={setMinutes}
              step={1}
              max={1440}
              unit="min"
              size="lg"
            />
          </View>
          <View style={styles.field}>
            <Stepper
              label="Segundos"
              value={seconds}
              onChange={setSeconds}
              step={1}
              max={59}
              unit="s"
              size="lg"
            />
          </View>
        </>
      ) : null}

      {correcting ? (
        <View style={styles.actions}>
          <Button
            title="Cancelar"
            variant="secondary"
            size="lg"
            disabled={busy}
            onPress={onCancel}
            style={styles.action}
          />
          <Button
            title="Guardar"
            icon="check"
            size="lg"
            loading={busy}
            onPress={pressDone}
            style={styles.action}
          />
        </View>
      ) : (
        <Button title="Hecho" icon="check" size="lg" loading={busy} onPress={pressDone} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  editor: {
    borderWidth: 2,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  field: { alignItems: 'center' },
  addWeight: { alignSelf: 'center' },
  weightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  action: { flex: 1 },
});
