import { describe, expect, it } from 'vitest';

import type { ExerciseSummary } from '@/db/stats';
import type { ExerciseCategory } from '@/db/types';

import {
  categoryTitle,
  cleanExerciseName,
  exerciseListView,
  exerciseType,
  filterExercises,
  findSameName,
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

describe('filterExercises', () => {
  const all = [
    summary('Dumbbell curl', 'fuerza', 12),
    summary('Plank', 'calistenia'),
    summary('Pull ups', 'calistenia', 30),
    summary('Running', 'cardio', 4),
  ];

  it('sin búsqueda deja la lista igual, con su orden', () => {
    expect(names(filterExercises(all))).toEqual(['Dumbbell curl', 'Plank', 'Pull ups', 'Running']);
    expect(names(filterExercises(all, '   '))).toEqual(['Dumbbell curl', 'Plank', 'Pull ups', 'Running']);
  });

  it('filtra sin distinguir mayúsculas ni tildes', () => {
    expect(names(filterExercises(all, '  PÚLL '))).toEqual(['Pull ups']);
    expect(names(filterExercises(all, 'l'))).toEqual(['Dumbbell curl', 'Plank', 'Pull ups']);
  });

  it('no devuelve nada cuando nada coincide', () => {
    expect(filterExercises(all, 'bench')).toEqual([]);
  });
});

describe('exerciseListView', () => {
  const at = (name: string, lastDate: string | null) => ({ ...summary(name, 'fuerza', 1), lastDate });
  const all = [
    at('Dumbbell curl', '2026-12-01'),
    at('Pull ups', '2026-09-10'),
    at('Seated leg press', '2022-05-04'),
    at('Plank', null),
  ];
  const today = '2026-12-05';

  it('sin búsqueda, solo los de los últimos 90 días, y cuántos quedan escondidos', () => {
    const view = exerciseListView(all, '', false, today);
    expect(names(view.rows)).toEqual(['Dumbbell curl', 'Pull ups']);
    expect(view).toMatchObject({ hidden: 2, canCollapse: false });
  });

  it('pidiendo todos se ven todos, y se pueden volver a esconder', () => {
    const view = exerciseListView(all, '', true, today);
    expect(names(view.rows)).toEqual(['Dumbbell curl', 'Pull ups', 'Seated leg press', 'Plank']);
    expect(view).toMatchObject({ hidden: 0, canCollapse: true });
  });

  it('al buscar se busca en todos, también en los antiguos', () => {
    const view = exerciseListView(all, 'press', false, today);
    expect(names(view.rows)).toEqual(['Seated leg press']);
    expect(view).toMatchObject({ hidden: 0, canCollapse: false });
  });

  it('sin ninguno reciente (una pausa larga) se ven todos, sin botón', () => {
    const view = exerciseListView(all, '', false, '2027-12-05');
    expect(view.rows).toHaveLength(4);
    expect(view).toMatchObject({ hidden: 0, canCollapse: false });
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
