/** Veřejné čtení ze Supabase obyčejným fetch, bez knihovny a bez přihlášení. */
import { supabaseConfig } from './config.ts';
import { groupByDate, type MealRow } from './menu.ts';
import { searchWords } from './search.ts';
import type { MenuDay, Rating, Review, ReviewSort, Stats } from './types.ts';

export const STRAVA_ID = '3198';
const MEAL = 'id,date,kind,number,name,original_name,allergens';

async function get<T>(table: string, params: Record<string, string> | [string, string][]): Promise<T> {
  if (!supabaseConfig) throw new Error('Supabase není nastavená.');
  const response = await fetch(`${supabaseConfig.url}/rest/v1/${table}?${new URLSearchParams(params)}`, {
    headers: { apikey: supabaseConfig.key }, signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${table}: HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

/** `date` je filtr PostgREST, třeba „eq.2027-01-05“. */
export async function fetchDays(date: string): Promise<MenuDay[]> {
  return groupByDate(await get<MealRow[]>('meals', {
    select: `${MEAL},cafeterias!inner()`, 'cafeterias.strava_id': `eq.${STRAVA_ID}`, active: 'is.true', date, order: 'date,slot',
  }));
}

export interface MealDetail extends MealRow { active: boolean; dish_id: string | null }

export async function fetchMeal(id: string): Promise<MealDetail | null> {
  return (await get<MealDetail[]>('meals', { select: `${MEAL},active,dish_id`, id: `eq.${id}` }))[0] ?? null;
}

export async function fetchRatings(mealIds: string[]): Promise<Map<string, Rating>> {
  if (!mealIds.length) return new Map();
  const rows = await get<{ meal_id: string; average: number; count: number }[]>('meal_ratings', {
    select: 'meal_id,average,count', meal_id: `in.(${mealIds.join(',')})`,
  });
  return new Map(rows.map((r) => [r.meal_id, { average: Number(r.average), count: r.count }]));
}

const orders: Record<ReviewSort, string> = {
  nejnovejsi: 'created_at.desc,id', nejstarsi: 'created_at.asc,id',
  nejlepsi: 'stars.desc,created_at.desc,id', nejhorsi: 'stars.asc,created_at.desc,id',
};

export async function fetchReviews(mealIds: string[], options: { sort?: ReviewSort; limit: number; offset?: number; withText?: boolean }): Promise<Review[]> {
  if (!mealIds.length) return [];
  const rows = await get<{ id: string; meal_id: string; stars: number; body: string | null; created_at: string; updated_at: string | null; profiles: { username: string } }[]>('reviews', {
    select: 'id,meal_id,stars,body,created_at,updated_at,profiles(username)',
    meal_id: `in.(${mealIds.join(',')})`, hidden_at: 'is.null', ...(options.withText ? { body: 'not.is.null' } : {}),
    order: orders[options.sort ?? 'nejnovejsi'], limit: String(options.limit), offset: String(options.offset ?? 0),
  });
  return rows.map((r) => ({
    id: r.id, mealId: r.meal_id, username: r.profiles.username, stars: r.stars, text: r.body ?? '',
    createdAt: r.created_at, edited: r.updated_at !== null,
  }));
}

/** Všechny dny, kdy se stejné jídlo vařilo, od nejnovějšího. */
export async function fetchAppearances(dishId: string): Promise<{ id: string; date: string; name: string }[]> {
  return get('meals', { select: 'id,date,name', dish_id: `eq.${dishId}`, active: 'is.true', order: 'date.desc', limit: '100' });
}

export async function fetchArchive(filter: { text: string; date: string; until: string; limit: number; offset: number }): Promise<MealRow[]> {
  const params: [string, string][] = [
    ['select', `${MEAL},cafeterias!inner()`], ['cafeterias.strava_id', `eq.${STRAVA_ID}`], ['active', 'is.true'],
    ['kind', 'in.(main,soup)'], ['date', `lte.${filter.until}`], ['order', 'date.desc,slot,id'],
    ['limit', String(filter.limit)], ['offset', String(filter.offset)],
  ];
  if (filter.date) params.push(['date', `eq.${filter.date}`]);
  for (const word of searchWords(filter.text)) params.push(['search', `like.*${word}*`]);
  return get<MealRow[]>('meals', params);
}

export const fetchStats = () => get<Stats>('rpc/cafeteria_stats', { p_strava_id: STRAVA_ID });
