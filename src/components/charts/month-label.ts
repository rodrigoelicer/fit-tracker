import { formatDayShort } from '@/domain/dates';

/** 'YYYY-MM' → "ago". Reutiliza los nombres de `formatDayShort` ("vie 27 nov"). */
export function formatMonthShort(month: string): string {
  return formatDayShort(`${month}-01`).split(' ')[2];
}
