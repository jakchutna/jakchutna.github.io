/** Veřejné čtení ze Supabase obyčejným fetch, bez knihovny a bez přihlášení. */
import { supabaseConfig } from './config.ts';
import { groupByDate, type MealRow } from './menu.ts';
import type { MenuDay, Rating, Review, ReviewSort } from './types.ts';

export const STRAVA_ID = '3198';
const MEAL = 'id,date,kind,number,name,original_name,allergens';

async function get<T>(table: string, params: Record<string, string>): Promise<T> {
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

export async function fetchMeal(id: string): Promise<(MealRow & { active: boolean }) | null> {
  return (await get<(MealRow & { active: boolean })[]>('meals', { select: `${MEAL},active`, id: `eq.${id}` }))[0] ?? null;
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
    mealId: r.meal_id, username: r.profiles.username, stars: r.stars, text: r.body ?? '',
    createdAt: r.created_at, edited: r.updated_at !== null,
  }));
}
