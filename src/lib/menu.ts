import { addDays } from './dates.ts';
import type { Meal, MenuDay } from './types.ts';

export const mains = (day: MenuDay): Meal[] =>
  day.meals.filter((m) => m.kind === 'main').sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));

export const ofKind = (day: MenuDay, kind: Meal['kind']): Meal[] => day.meals.filter((m) => m.kind === kind);

export const findDay = (days: MenuDay[], date: string) => days.find((d) => d.date === date);

export const nextDay = (days: MenuDay[], after: string) =>
  days.filter((d) => d.date > after).sort((a, b) => a.date.localeCompare(b.date))[0];

/** Popisek dne vzhledem k dnešku: „Dnes“, „Zítra“, nebo nic. */
export function relativeLabel(date: string, today: string): string | null {
  if (date === today) return 'Dnes';
  if (date === addDays(today, 1)) return 'Zítra';
  return null;
}

/** Datum z adresy přijmeme jen ve správném tvaru, jinak ukážeme dnešek. */
export function requestedDate(search: string, today: string): string {
  const value = new URLSearchParams(search).get('datum');
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : today;
}
