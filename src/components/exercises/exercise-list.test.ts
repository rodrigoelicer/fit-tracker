import { describe, expect, it } from 'vitest';

import type { ExerciseSummary } from '@/db/stats';
import type { ExerciseCategory } from '@/db/types';

import {
  categoryTitle,
  cleanExerciseName,
  exerciseType,
  findSameName,
  groupExercises,
  summaryCaption,
} from './exercise-list';

let nextId = 1;
function summary(name: string, category: ExerciseCategory, sessions = 0): ExerciseSummary {
  return {
    exercise: {
      id: nextId++,
      name,
      kind: category === 'cardio' ? 'cardio' : 'strength',
      category,
      usesWeight: category === 'fuerza',
      usesBand: false,
      restSeconds: 150,
    },
    sessions,
    lastDate: sessions > 0 ? '2026-11-03' : null,
  };
}

const names = (items: ExerciseSummary[]) => items.map((item) => item.exercise.name);

describe('groupExercises', () => {
  const all = [
    summary('Dumbbell curl', 'fuerza', 12),
    summary('Plank', 'calistenia'),
    summary('Pull ups', 'calistenia', 30),
    summary('Running', 'cardio', 4),
    summary('Squats', 'fuerza', 1),
  ];

  it('separa por categoría y respeta el orden recibido, con o sin historial', () => {
    const groups = groupExercises(all);
    expect(groups.map((group) => group.title)).toEqual(['Strength', 'Calisthenics', 'Cardio']);
    expect(names(groups[0].items)).toEqual(['Dumbbell curl', 'Squats']);
    expect(names(groups[1].items)).toEqual(['Plank', 'Pull ups']);
    expect(names(groups[2].items)).toEqual(['Running']);
  });

  it('filtra por lo buscado sin distinguir mayúsculas ni tildes, y omite los grupos vacíos', () => {
    const groups = groupExercises(all, '  PÚLL ');
    expect(groups.map((group) => group.title)).toEqual(['Calisthenics']);
    expect(names(groups[0].items)).toEqual(['Pull ups']);
  });

  it('no devuelve grupos cuando nada coincide', () => {
    expect(groupExercises(all, 'bench')).toEqual([]);
  });
});

describe('summaryCaption', () => {
  it('distingue un ejercicio sin historial y usa el singular', () => {
    const today = '2026-12-01';
    expect(summaryCaption(summary('Plank', 'calistenia'), today)).toBe('No history');
    expect(summaryCaption(summary('Squats', 'fuerza', 1), today)).toBe('1 workout · last Tue 3 Nov');
    expect(summaryCaption(summary('Pull ups', 'calistenia', 30), today)).toBe(
      '30 workouts · last Tue 3 Nov',
    );
  });

  it('agrega el año cuando la última vez fue en otro año', () => {
    expect(summaryCaption(summary('Squats', 'fuerza', 2), '2027-01-05')).toBe(
      '2 workouts · last Tue 3 Nov 2026',
    );
  });
});

describe('cleanExerciseName', () => {
  it('quita espacios de más y pone la primera letra en mayúscula', () => {
    expect(cleanExerciseName('  cable   row ')).toBe('Cable row');
    expect(cleanExerciseName('Face Pull')).toBe('Face Pull');
    expect(cleanExerciseName('   ')).toBe('');
  });
});

describe('findSameName', () => {
  const existing = ['Pull ups', 'Dumbbell curl'];

  it('encuentra el mismo nombre aunque cambien mayúsculas, tildes o espacios', () => {
    expect(findSameName('pull  UPS', existing)).toBe('Pull ups');
    expect(findSameName('Dúmbbell curl', existing)).toBe('Dumbbell curl');
  });

  it('no confunde un nombre que solo contiene a otro, ni un nombre vacío', () => {
    expect(findSameName('Pull', existing)).toBeNull();
    expect(findSameName('  ', existing)).toBeNull();
  });
});

describe('exerciseType y categoryTitle', () => {
  it('dan el tipo con que se creó el ejercicio y el nombre de su categoría', () => {
    expect(exerciseType({ kind: 'strength', usesWeight: true }).title).toBe('Weighted');
    expect(exerciseType({ kind: 'strength', usesWeight: false }).title).toBe('Bodyweight');
    expect(exerciseType({ kind: 'timed', usesWeight: false }).title).toBe('Timed');
    expect(exerciseType({ kind: 'cardio', usesWeight: false }).title).toBe('Cardio');
    expect(exerciseType({ kind: 'timed', usesWeight: false }).hint).toBe('How long you hold it, like a plank');
    expect(['fuerza', 'calistenia', 'cardio'].map((c) => categoryTitle(c as ExerciseCategory))).toEqual([
      'Strength',
      'Calisthenics',
      'Cardio',
    ]);
  });
});

