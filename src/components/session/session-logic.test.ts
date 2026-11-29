import { describe, expect, it } from 'vitest';

import type { Exercise, SetRow, WorkoutDetail, WorkoutExerciseDetail } from '@/db/types';

import { canComplete, nextPlanned, plannedSets, setKey, setsToRetarget } from './session-logic';

let nextId = 1;

function makeSet(values: Partial<SetRow> = {}): SetRow {
  const id = nextId++;
  return {
    id,
    workoutExerciseId: 0,
    position: id,
    weightKg: null,
    reps: null,
    bandReps: null,
    durationS: null,
    distanceKm: null,
    done: false,
    doneAt: null,
    ...values,
  };
}

function makeEntry(exercise: Partial<Exercise>, sets: SetRow[]): WorkoutExerciseDetail {
  const id = nextId++;
  return {
    id,
    workoutId: 1,
    exerciseId: id,
    position: id,
    label: null,
    exercise: {
      id,
      name: `Ejercicio ${id}`,
      kind: 'strength',
      category: 'fuerza',
      usesWeight: true,
      usesBand: false,
      restSeconds: 150,
      ...exercise,
    },
    sets,
  };
}

function makeWorkout(exercises: WorkoutExerciseDetail[]): WorkoutDetail {
  return {
    id: 1,
    date: '2026-11-29',
    title: null,
    note: null,
    startedAt: null,
    finishedAt: null,
    source: 'app',
    exercises,
  };
}

describe('nextPlanned', () => {
  it('sigue con la serie siguiente del mismo ejercicio', () => {
    const sets = [makeSet({ done: true }), makeSet(), makeSet()];
    const other = makeEntry({}, [makeSet()]);
    const workout = makeWorkout([makeEntry({}, sets), other]);
    expect(nextPlanned(workout, sets[1])?.set.id).toBe(sets[2].id);
  });

  it('vuelve a una serie anterior del mismo ejercicio antes de cambiar de ejercicio', () => {
    const sets = [makeSet(), makeSet({ done: true }), makeSet()];
    const below = makeEntry({}, [makeSet()]);
    const workout = makeWorkout([makeEntry({}, sets), below]);
    // Se confirma la última: queda pendiente la primera del mismo ejercicio.
    expect(nextPlanned(workout, sets[2])?.set.id).toBe(sets[0].id);
  });

  it('al terminar un ejercicio pasa al de más abajo y, si no hay, al de arriba', () => {
    const above = makeEntry({}, [makeSet()]);
    const middleSets = [makeSet()];
    const below = makeEntry({}, [makeSet()]);
    const workout = makeWorkout([above, makeEntry({}, middleSets), below]);
    expect(nextPlanned(workout, middleSets[0])?.set.id).toBe(below.sets[0].id);

    below.sets[0].done = true;
    expect(nextPlanned(workout, middleSets[0])?.set.id).toBe(above.sets[0].id);
  });

  it('devuelve null cuando no queda nada pendiente', () => {
    const only = makeSet();
    const workout = makeWorkout([makeEntry({}, [makeSet({ done: true }), only])]);
    expect(nextPlanned(workout, only)).toBeNull();
    expect(plannedSets(workout).map((ref) => ref.set.id)).toEqual([only.id]);
  });
});

describe('setsToRetarget', () => {
  it('lleva el peso nuevo a las series pendientes que tenían el peso anterior', () => {
    const sets = [makeSet({ weightKg: 10 }), makeSet({ weightKg: 10 }), makeSet({ weightKg: 10 })];
    const entry = makeEntry({}, sets);
    expect(setsToRetarget(entry, sets[0], { weightKg: 11.5, reps: 10 }).map((s) => s.id)).toEqual([
      sets[1].id,
      sets[2].id,
    ]);
  });

  it('respeta las series que venían planificadas con otro peso y las ya hechas', () => {
    // Como en "8kg x10 x1. 9kg x10 x2": subir la primera no debe pisar las de 9 kg.
    const sets = [
      makeSet({ weightKg: 8 }),
      makeSet({ weightKg: 9 }),
      makeSet({ weightKg: 8, done: true }),
    ];
    const entry = makeEntry({}, sets);
    expect(setsToRetarget(entry, sets[0], { weightKg: 8.5, reps: 10 })).toEqual([]);
  });

  it('no hace nada si el peso no cambió o el ejercicio no usa peso', () => {
    const sets = [makeSet({ weightKg: 10 }), makeSet({ weightKg: 10 })];
    expect(setsToRetarget(makeEntry({}, sets), sets[0], { weightKg: 10, reps: 12 })).toEqual([]);

    const bodyweight = [makeSet({ reps: 10 }), makeSet({ reps: 10 })];
    const entry = makeEntry({ usesWeight: false }, bodyweight);
    expect(setsToRetarget(entry, bodyweight[0], { weightKg: 5, reps: 10 })).toEqual([]);
  });
});

describe('canComplete y setKey', () => {
  it('exige el dato principal según el tipo de ejercicio', () => {
    expect(canComplete('strength', { weightKg: 10 })).toBe(false);
    expect(canComplete('strength', { reps: 10 })).toBe(true);
    expect(canComplete('strength', { reps: 0, bandReps: 6 })).toBe(true);
    expect(canComplete('timed', { durationS: 0 })).toBe(false);
    expect(canComplete('timed', { durationS: 45 })).toBe(true);
    expect(canComplete('cardio', {})).toBe(false);
    expect(canComplete('cardio', { distanceKm: 5 })).toBe(true);
    expect(canComplete('cardio', { durationS: 1800 })).toBe(true);
  });

  it('la clave cambia cuando cambian los valores planificados', () => {
    const set = makeSet({ weightKg: 10, reps: 10 });
    expect(setKey({ ...set, weightKg: 11.5 })).not.toBe(setKey(set));
    expect(setKey({ ...set })).toBe(setKey(set));
  });
});
