import { formatDayShort } from '@/domain/dates';

/** 'YYYY-MM' → "Aug". Reutiliza los nombres de `formatDayShort` ("Fri 27 Nov"). */
export function formatMonthShort(month: string): string {
  return formatDayShort(`${month}-01`).split(' ')[2];
}
