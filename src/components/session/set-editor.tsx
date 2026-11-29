import { useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { notify } from '@/components/ui/dialog';
import { Stepper } from '@/components/ui/stepper';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, useTheme } from '@/constants/theme';
import type { Exercise, ExerciseKind, SetRow, SetValues } from '@/db/types';

import { canComplete } from './session-logic';

const MISSING_VALUE: Record<ExerciseKind, string> = {
  strength: 'Anota las repeticiones antes de marcarla como hecha.',
  timed: 'Anota los segundos antes de marcarla como hecha.',
  cardio: 'Anota la distancia o el tiempo antes de marcarla como hecha.',
};

export interface SetEditorProps {
  exercise: Exercise;
  set: SetRow;
  /** Número de la serie que se muestra (desde 1). */
  number: number;
  busy: boolean;
  onDone: (values: SetValues) => void;
  onDelete: () => void;
}

/**
 * Editor de la serie actual. Guarda un borrador local con los valores planificados; nada se escribe
 * hasta tocar "Hecho". El padre le pone una `key` que cambia con los valores planificados.
 */
export function SetEditor({ exercise, set, number, busy, onDone, onDelete }: SetEditorProps) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<SetValues>(() => ({
    weightKg: set.weightKg,
    reps: set.reps,
    bandReps: set.bandReps,
    durationS: set.durationS,
    distanceKm: set.distanceKm,
  }));

  // Copia del borrador para leerlo después de que el teclado se cierre (fuera del render).
  const latest = useRef(draft);

  const update = (patch: SetValues) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
  };

  // El Stepper guarda lo escrito a mano solo al perder el foco, y tocar "Hecho" no cierra el
  // teclado. Si está abierto, primero se cierra (eso guarda el número) y después se confirma.
  const confirm = () => {
    const values = latest.current;
    if (!canComplete(exercise.kind, values)) {
      notify('Falta anotar la serie', MISSING_VALUE[exercise.kind]);
      return;
    }
    onDone(values);
  };

  const pressDone = () => {
    if (!Keyboard.isVisible()) {
      confirm();
      return;
    }
    let sent = false;
    const send = () => {
      if (sent) return;
      sent = true;
      subscription.remove();
      clearTimeout(fallback);
      confirm();
    };
    const subscription = Keyboard.addListener('keyboardDidHide', send);
    const fallback = setTimeout(send, 500);
    Keyboard.dismiss();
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

  return (
    <View style={[styles.editor, { borderColor: colors.accent, backgroundColor: colors.surface }]}>
      <View style={styles.header}>
        <Txt variant="label" color="accent">
          Serie {number}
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
                step={0.5}
                max={500}
                unit="kg"
                size="lg"
              />
            </View>
          ) : null}
          <View style={styles.field}>
            <Stepper
              label="Repeticiones"
              value={draft.reps ?? null}
              onChange={(value) => update({ reps: Math.round(value) })}
              step={1}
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
                onChange={(value) => update({ bandReps: Math.round(value) })}
                step={1}
                max={1000}
                unit="con banda"
                size="md"
              />
            </View>
          ) : null}
        </>
      ) : null}

      {exercise.kind === 'timed' ? (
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
      ) : null}

      {exercise.kind === 'cardio' ? (
        <>
          <View style={styles.field}>
            <Stepper
              label="Distancia"
              value={draft.distanceKm ?? null}
              onChange={(value) => update({ distanceKm: value })}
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

      <Button
        title="Hecho"
        icon="check"
        size="lg"
        loading={busy}
        onPress={pressDone}
      />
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
});
