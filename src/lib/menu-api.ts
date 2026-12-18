import { fetchDays } from './api.ts';
import type { MenuDay } from './types.ts';

const FRESH_MS = 10 * 60 * 1000;

/** Nadcházející dny držíme 10 minut v prohlížeči; při výpadku poslouží i starší kopie. */
async function upcoming(today: string): Promise<MenuDay[]> {
  const key = `jakchutna.menu2.${today}`;
  let cached: { at: number; days: MenuDay[] } | null = null;
  try { cached = JSON.parse(sessionStorage.getItem(key) ?? 'null'); } catch { /* poškozená nebo nedostupná */ }
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.days;
  try {
    const days = await fetchDays(`gte.${today}`);
    try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), days })); } catch { /* plné úložiště */ }
    return days;
  } catch (error) {
    if (cached) return cached.days;
    throw error;
  }
}

export async function fetchMenu(today: string, date: string): Promise<MenuDay[]> {
  const [past, next] = await Promise.all([date < today ? fetchDays(`eq.${date}`) : [], upcoming(today)]);
  return [...past, ...next];
}
