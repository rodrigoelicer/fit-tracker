import { describe, expect, it } from 'vitest';

import { REAL_NOTES } from '@/db/testing';

import { parseNotes, type ParsedDay } from './notes-parser';

const TODAY = '2026-11-29';
const fixture = REAL_NOTES ?? '';
const result = parseNotes(fixture, TODAY);

function day(date: string): ParsedDay {
  const found = result.days.find((d) => d.date === date);
  if (!found) throw new Error(`No hay día ${date}`);
  return found;
}

function entry(date: string, rawName: string) {
  const found = day(date).entries.find((e) => e.rawName === rawName);
  if (!found) throw new Error(`No hay ${rawName} en ${date}`);
  return found;
}

describe.skipIf(REAL_NOTES === null)('parseNotes sobre las notas reales', () => {
  it('lee 55 días únicos sin advertencias', () => {
    expect(result.days).toHaveLength(55);
    expect(new Set(result.days.map((d) => d.date)).size).toBe(55);
    expect(result.days[0].date).toBe('2026-11-27');
    expect(result.days[54].date).toBe('2026-07-23');
    expect(result.warnings).toEqual([]);
  });

  it('deja una línea sin sesión como nota suelta el día después de la sesión anterior', () => {
    expect(result.notes).toEqual([{ date: '2026-08-10', text: expect.any(String) }]);
  });

  it('lee bloques de peso x reps x series', () => {
    expect(day('2026-11-27').entries).toHaveLength(4);
    expect(entry('2026-11-27', 'Biceps').sets).toEqual(Array(3).fill({ weightKg: 10, reps: 10 }));
    expect(entry('2026-11-27', 'Triceps overhead').sets[0].weightKg).toBe(11.5);
    expect(entry('2026-11-27', 'Reverse wrist curl').sets[0].weightKg).toBe(3.5);
  });

  it('lee varios bloques en una línea', () => {
    const biceps = entry('2026-10-11', 'Biceps').sets;
    expect(biceps).toEqual([
      { weightKg: 9, reps: 10 },
      { weightKg: 9, reps: 10 },
      { weightKg: 10, reps: 10 },
    ]);
    expect(entry('2026-10-11', 'Triceps overhead').sets).toEqual([
      { weightKg: 8, reps: 10 },
      { weightKg: 8, reps: 10 },
      { weightKg: 9, reps: 10 },
    ]);
    expect(entry('2026-09-21', 'Biceps').sets).toEqual([
      { weightKg: 8, reps: 10 },
      { weightKg: 9, reps: 10 },
      { weightKg: 10, reps: 8 },
    ]);
  });

  it('lee pull ups con banda', () => {
    expect(entry('2026-10-12', 'Pull ups').sets).toEqual([
      { reps: 10 },
      { reps: 6, bandReps: 3 },
      { reps: 5, bandReps: 3 },
      { reps: 0, bandReps: 9 },
      { reps: 0, bandReps: 6 },
    ]);
    expect(entry('2026-11-06', 'Pull ups').sets).toEqual([{ reps: 8 }, { reps: 8 }, { reps: 9, bandReps: 1 }]);
  });

  it('lee distancia, duración y el nombre con año', () => {
    expect(day('2026-11-15').entries).toHaveLength(1);
    expect(day('2026-11-15').entries[0]).toMatchObject({
      rawName: expect.stringMatching(/2026$/),
      sets: [{ distanceKm: 5 }],
    });
    expect(entry('2026-10-10', 'Trote').sets).toEqual([{ distanceKm: 5.5 }]);
    expect(entry('2026-09-20', 'Bici').sets).toEqual([{ durationS: 2400 }]);
    expect(entry('2026-11-06', 'Dead hangs').sets).toEqual([{ durationS: 40 }]);
  });

  it('lee sesiones con título y máquinas de peso fijo', () => {
    const d = day('2026-09-06');
    expect(d.title).toEqual(expect.any(String));
    expect(d.entries).toHaveLength(5);
    for (const e of d.entries) expect(e.sets).toHaveLength(1);
    expect(entry('2026-09-06', 'Sentadilla press sentado').sets).toEqual([{ weightKg: 50 }]);
    expect(day('2026-08-30')).toMatchObject({ title: d.title, entries: [] });
  });

  it('lee push ups, squats y sentadillas', () => {
    const d = day('2026-09-17');
    expect(d.entries).toHaveLength(4);
    expect(d.entries[3]).toMatchObject({ rawName: 'Push ups', sets: [{ reps: 10 }] });
    expect(entry('2026-11-08', 'Squats').sets).toEqual(Array(4).fill({ reps: 20 }));
    expect(entry('2026-07-28', 'Sentadilla').sets).toEqual([{ reps: 10 }, { reps: 10 }]);
    expect(entry('2026-07-26', 'Sentadilla').sets).toEqual(Array(2).fill({ weightKg: 16, reps: 10 }));
  });
});

describe('parseNotes: años', () => {
  it('infiere el año hacia atrás desde hoy', () => {
    const r = parseNotes('5 enero\nBiceps. 10kg x10 x3\n\n28 diciembre\nTrote 4km\n', '2027-01-10');
    expect(r.days.map((d) => d.date)).toEqual(['2027-01-05', '2026-12-28']);
  });

  it('respeta el año explícito y mueve el cursor', () => {
    const r = parseNotes('3 de marzo de 2025\nTrote 4km\n\n20 diciembre\nTrote 3km\n', '2027-01-10');
    expect(r.days.map((d) => d.date)).toEqual(['2025-03-03', '2024-12-20']);
    expect(parseNotes('27 noviembre 2025\nTrote 4km', TODAY).days[0].date).toBe('2025-11-27');
  });

  it('acepta setiembre y mayúsculas', () => {
    expect(parseNotes('1 SETIEMBRE \nTrote 4km', TODAY).days[0].date).toBe('2026-09-01');
  });
});

describe('parseNotes: gramáticas sueltas', () => {
  const parse = (line: string) => parseNotes(`1 noviembre\n${line}`, TODAY).days[0];

  it('duración con reloj y unidades', () => {
    expect(parse('Dead hang 1:30').entries[0]).toMatchObject({ rawName: 'Dead hang', sets: [{ durationS: 90 }] });
    expect(parse('Plancha 45seg').entries[0].sets).toEqual([{ durationS: 45 }]);
    expect(parse('Plancha 2min').entries[0].sets).toEqual([{ durationS: 120 }]);
  });

  it('distancia con duración', () => {
    expect(parse('Trote 5km en 28:30').entries[0].sets).toEqual([{ distanceKm: 5, durationS: 1710 }]);
    expect(parse('Trote 5km 30min').entries[0].sets).toEqual([{ distanceKm: 5, durationS: 1800 }]);
    expect(parse('Trote 10km en 1:05:00').entries[0].sets).toEqual([{ distanceKm: 10, durationS: 3900 }]);
    expect(parse('Trote 5.5 km').entries[0].sets).toEqual([{ distanceKm: 5.5 }]);
  });

  it('decimales con coma y espacios opcionales', () => {
    expect(parse('Biceps 11,5 kg X 10 x 2').entries[0].sets).toEqual(Array(2).fill({ weightKg: 11.5, reps: 10 }));
    expect(parse('Trote 3,7km').entries[0].sets).toEqual([{ distanceKm: 3.7 }]);
  });

  it('duración inicial', () => {
    expect(parse('40min bici').entries[0]).toMatchObject({ rawName: 'Bici', sets: [{ durationS: 2400 }] });
  });

  it('una lista con un solo ítem', () => {
    expect(parse('Chin ups. 7').entries[0]).toMatchObject({ rawName: 'Chin ups', sets: [{ reps: 7 }] });
  });

  it('línea sin medida: título si va primero, nota si no', () => {
    const d = parse('Piernas con Juan\nTrote 4km\nSe sintió bien');
    expect(d.title).toBe('Piernas con Juan');
    expect(d.notes).toEqual(['Se sintió bien']);
  });

  it('un día vacío da advertencia y se descarta', () => {
    const r = parseNotes('1 noviembre\n\n2 noviembre\nTrote 4km', TODAY);
    expect(r.days).toHaveLength(1);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0].lineNumber).toBe(1);
  });

  it('sin días, la nota suelta cae en hoy', () => {
    expect(parseNotes('Hola', TODAY).notes).toEqual([{ date: TODAY, text: 'Hola' }]);
  });
});
