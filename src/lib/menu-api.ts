import { groupByDate, type MealRow } from './menu.ts';
import type { MenuDay } from './types.ts';

const STRAVA_ID = '3198';
const FRESH_MS = 10 * 60 * 1000;

interface Config { url: string; key: string }

async function query(config: Config, dateFilter: string): Promise<MenuDay[]> {
  const params = new URLSearchParams({
    select: 'date,kind,number,name,original_name,allergens,cafeterias!inner()',
    'cafeterias.strava_id': `eq.${STRAVA_ID}`,
    active: 'is.true',
    date: dateFilter,
    order: 'date,slot',
  });
  const response = await fetch(`${config.url}/rest/v1/meals?${params}`, {
    headers: { apikey: config.key }, signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Jídelníček: HTTP ${response.status}`);
  return groupByDate(await response.json() as MealRow[]);
}

/** Nadcházející dny držíme 10 minut v prohlížeči; při výpadku poslouží i starší kopie. */
async function upcoming(config: Config, today: string): Promise<MenuDay[]> {
  const key = `jakchutna.menu.${today}`;
  let cached: { at: number; days: MenuDay[] } | null = null;
  try { cached = JSON.parse(sessionStorage.getItem(key) ?? 'null'); } catch { /* poškozená nebo nedostupná */ }
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.days;
  try {
    const days = await query(config, `gte.${today}`);
    try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), days })); } catch { /* plné úložiště */ }
    return days;
  } catch (error) {
    if (cached) return cached.days;
    throw error;
  }
}

export async function fetchMenu(config: Config, today: string, date: string): Promise<MenuDay[]> {
  const [past, next] = await Promise.all([date < today ? query(config, `eq.${date}`) : [], upcoming(config, today)]);
  return [...past, ...next];
}
