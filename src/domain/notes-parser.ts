/**
 * Parser de las notas de entrenamiento que el usuario llevaba en texto libre (en español).
 * Es lógica pura: no toca la base de datos. Ver `notes-import.ts` para escribir el resultado.
 */

import type { ExerciseCategory, ExerciseKind } from '@/db/types';

export interface ParsedSet {
  /** En ejercicios con el peso del cuerpo (pull ups, plank) es el peso agregado. */
  weightKg?: number;
  /** Puede terminar en .5: media repetición. */
  reps?: number;
  bandReps?: number;
  durationS?: number;
  distanceKm?: number;
}

export interface ParsedEntry {
  /** Nombre tal como lo escribió el usuario, sin espacios ni puntuación al final. */
  rawName: string;
  sets: ParsedSet[];
  /** Línea original (con espacios normalizados). */
  line: string;
  /**
   * Solo en entradas que vienen de un archivo JSON (ver `import-file.ts`), aunque sea null: el
   * nombre se respeta tal cual y esta es la etiqueta del ejercicio en esa sesión.
   */
  label?: string | null;
  /** Dificultad percibida del ejercicio en esa sesión, de 1 a 10. Solo desde un archivo JSON. */
  difficulty?: number;
}

export interface ParsedDay {
  /** 'YYYY-MM-DD' */
  date: string;
  title: string | null;
  notes: string[];
  entries: ParsedEntry[];
}

/** Nota suelta que no está dentro de ningún día. */
export interface ParsedNote {
  date: string;
  text: string;
}

export interface ParseWarning {
  lineNumber: number;
  line: string;
  message: string;
}

/**
 * Cómo crear un ejercicio que todavía no existe en la app, en vez de deducirlo de sus series.
 * Solo viene de un archivo JSON.
 */
export interface ExerciseDefinition {
  name: string;
  kind: ExerciseKind;
  category: ExerciseCategory;
  /** El peso es la carga principal (mancuernas, barra, máquina). Por defecto, no. */
  usesWeight?: boolean;
  usesBand?: boolean;
  restSeconds?: number;
}

export interface ParseResult {
  days: ParsedDay[];
  notes: ParsedNote[];
  warnings: ParseWarning[];
  definitions?: ExerciseDefinition[];
}

// ---------------------------------------------------------------------------
// Fechas

const MONTHS: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

const DATE_LINE = new RegExp(
  `^(\\d{1,2})\\s+(?:de\\s+)?(${Object.keys(MONTHS).join('|')})(?:\\s+(?:de\\s+)?(\\d{4}))?$`,
  'i',
);

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

function isValidDate(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function formatDate(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const result = new Date(Date.UTC(y, m - 1, d + days));
  return formatDate(result.getUTCFullYear(), result.getUTCMonth() + 1, result.getUTCDate());
}

/** Último año en que `day/month` cae en o antes de `cursor` (el texto va de lo nuevo a lo viejo). */
function inferDate(day: number, month: number, cursor: string): string | null {
  let year = Number(cursor.slice(0, 4));
  for (let i = 0; i < 12; i++, year--) {
    if (!isValidDate(year, month, day)) continue;
    const candidate = formatDate(year, month, day);
    if (candidate <= cursor) return candidate;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Medidas

const NUM = '\\d+(?:[.,]\\d+)?';

function num(text: string): number {
  return Number(text.replace(',', '.'));
}

const BLOCK = new RegExp(`^(?:(${NUM})\\s*kg\\s*)?x\\s*(\\d+)(?:\\s*x\\s*(\\d+))?$`, 'i');
const WEIGHT_ONLY = new RegExp(`^(${NUM})\\s*kg$`, 'i');
const REPS_X_SETS = /^(\d+)\s*x\s*(\d+)$/i;
const REPS_ITEM = /^(?:(\d+))?\s*(?:\(\+(\d+)\))?$/;
const DURATION_UNIT = new RegExp(`^(${NUM})\\s*(s|seg|min)$`, 'i');
const DURATION_CLOCK = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/;
const DISTANCE = new RegExp(`^(${NUM})\\s*km(?:\\s+(?:en\\s+)?(.+))?$`, 'i');

function parseDuration(text: string): number | null {
  const unit = DURATION_UNIT.exec(text);
  if (unit) {
    const value = num(unit[1]);
    return Math.round(unit[2].toLowerCase() === 'min' ? value * 60 : value);
  }
  const clock = DURATION_CLOCK.exec(text);
  if (clock) {
    const hours = clock[1] ? Number(clock[1]) : 0;
    return hours * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  }
  return null;
}

function parseBlocks(measure: string): ParsedSet[] | null {
  // Un punto seguido de espacio separa bloques; el punto decimal (3.5kg) no.
  const blocks = measure.split(/\.\s+/);
  const sets: ParsedSet[] = [];
  for (const block of blocks) {
    const match = BLOCK.exec(block.trim());
    if (!match) return null;
    const count = match[3] ? Number(match[3]) : 1;
    for (let i = 0; i < count; i++) {
      const set: ParsedSet = {};
      if (match[1] !== undefined) set.weightKg = num(match[1]);
      set.reps = Number(match[2]);
      sets.push(set);
    }
  }
  return sets;
}

function parseRepsList(measure: string): ParsedSet[] | null {
  const sets: ParsedSet[] = [];
  for (const item of measure.split(/\s*-\s*/)) {
    const match = REPS_ITEM.exec(item.trim());
    if (!match || (match[1] === undefined && match[2] === undefined)) return null;
    const set: ParsedSet = { reps: match[1] !== undefined ? Number(match[1]) : 0 };
    if (match[2] !== undefined) set.bandReps = Number(match[2]);
    sets.push(set);
  }
  return sets;
}

/** Interpreta una medida completa; null si no coincide con ninguna gramática. */
function parseMeasure(measure: string): ParsedSet[] | null {
  const blocks = parseBlocks(measure);
  if (blocks) return blocks;

  const weight = WEIGHT_ONLY.exec(measure);
  if (weight) return [{ weightKg: num(weight[1]) }];

  const repsSets = REPS_X_SETS.exec(measure);
  if (repsSets) {
    return Array.from({ length: Number(repsSets[2]) }, () => ({ reps: Number(repsSets[1]) }));
  }

  const repsList = parseRepsList(measure);
  if (repsList) return repsList;

  const duration = parseDuration(measure);
  if (duration !== null) return [{ durationS: duration }];

  const distance = DISTANCE.exec(measure);
  if (distance) {
    const set: ParsedSet = { distanceKm: num(distance[1]) };
    if (distance[2] !== undefined) {
      const durationS = parseDuration(distance[2].trim());
      if (durationS === null) return null;
      set.durationS = durationS;
    }
    return [set];
  }
  return null;
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const LEADING_DURATION = new RegExp(`^(${NUM})\\s*min\\s+(.+)$`, 'i');

/** Intenta leer una línea como ejercicio; null si no lo es. */
function parseEntry(line: string): ParsedEntry | null {
  const leading = LEADING_DURATION.exec(line);
  if (leading && /\p{L}/u.test(leading[2])) {
    return {
      rawName: upperFirst(leading[2].replace(/[.:\-\s]+$/, '')),
      sets: [{ durationS: Math.round(num(leading[1]) * 60) }],
      line,
    };
  }

  const words = line.split(' ');
  for (let i = 1; i < words.length; i++) {
    const sets = parseMeasure(words.slice(i).join(' '));
    if (!sets) continue;
    const name = words.slice(0, i).join(' ').replace(/[.:\-\s]+$/, '');
    if (!/\p{L}/u.test(name)) continue;
    return { rawName: name, sets, line };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Texto completo

type Item =
  | { type: 'day'; date: string }
  | { type: 'orphan'; text: string };

export function parseNotes(text: string, today: string): ParseResult {
  const days: ParsedDay[] = [];
  const orphans: { text: string; itemIndex: number }[] = [];
  const items: Item[] = [];
  const warnings: ParseWarning[] = [];

  let cursor = today;
  let current: { day: ParsedDay; lineNumber: number; line: string } | null = null;

  const closeDay = () => {
    if (!current) return;
    const { day } = current;
    if (day.title === null && day.entries.length === 0 && day.notes.length === 0) {
      warnings.push({
        lineNumber: current.lineNumber,
        line: current.line,
        message: 'Día sin contenido: se ignoró.',
      });
    } else {
      days.push(day);
    }
    current = null;
  };

  const lines = text.split(/\r?\n/);
  lines.forEach((rawLine, index) => {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    const lineNumber = index + 1;

    if (line === '') {
      closeDay();
      return;
    }

    const dateMatch = DATE_LINE.exec(line);
    if (dateMatch) {
      closeDay();
      const dayNumber = Number(dateMatch[1]);
      const month = MONTHS[dateMatch[2].toLowerCase()];
      let date: string | null;
      if (dateMatch[3]) {
        const year = Number(dateMatch[3]);
        date = isValidDate(year, month, dayNumber) ? formatDate(year, month, dayNumber) : null;
      } else {
        date = inferDate(dayNumber, month, cursor);
      }
      if (!date) {
        warnings.push({ lineNumber, line, message: 'Fecha inválida: se ignoró la línea.' });
        return;
      }
      cursor = date;
      items.push({ type: 'day', date });
      current = { day: { date, title: null, notes: [], entries: [] }, lineNumber, line };
      return;
    }

    if (!current) {
      items.push({ type: 'orphan', text: line });
      orphans.push({ text: line, itemIndex: items.length - 1 });
      return;
    }

    const entry = parseEntry(line);
    if (entry) {
      current.day.entries.push(entry);
    } else if (current.day.title === null && current.day.entries.length === 0) {
      current.day.title = line;
    } else {
      current.day.notes.push(line);
    }
  });
  closeDay();

  const notes: ParsedNote[] = orphans.map(({ text: noteText, itemIndex }) => {
    const nextDay = items.slice(itemIndex + 1).find((item) => item.type === 'day');
    if (nextDay && nextDay.type === 'day') return { date: addDays(nextDay.date, 1), text: noteText };
    for (let i = itemIndex - 1; i >= 0; i--) {
      const item = items[i];
      if (item.type === 'day') return { date: item.date, text: noteText };
    }
    return { date: today, text: noteText };
  });

  return { days, notes, warnings };
}
