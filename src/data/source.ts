/**
 * Data pro úvodní stránku: ze Supabase, a bez nastavení z ukázky.
 * V ukázce jsou jídla skutečná, ale hodnocení a recenze VYMYŠLENÉ.
 */
import { fetchRatings, fetchReviews } from '../lib/api.ts';
import { supabaseConfig } from '../lib/config.ts';
import { fetchMenu } from '../lib/menu-api.ts';
import { mains } from '../lib/menu.ts';
import type { Meal, MenuDay, Rating, Review } from '../lib/types.ts';
import sampleMenu from './sample-menu.json';

export const IS_SAMPLE = !supabaseConfig;
/** Strava.cz název jídelny neposílá, proto je zadaný ručně. */
export const CAFETERIA_NAME = 'Gymnázium Turnov';

const sampleId = '2026-12-18/main/1';
const sampleReviews: Review[] = ([
  ['knedlikova_vila', 5, 'Konečně pořádně ochucené. Přidal bych si klidně dvakrát.'],
  ['treti_lavice', 4, 'Maso dobré, těstoviny trochu rozvařené.'],
  ['hlad_po_telaku', 3, 'Ve 12:15 už bylo vlažné, jinak v pohodě.'],
] as const).map(([username, stars, text]) => ({ mealId: sampleId, username, stars, text, createdAt: '2026-12-18T12:30:00Z', edited: false }));

export async function loadMenu(today: string, date: string): Promise<MenuDay[]> {
  if (!IS_SAMPLE) return fetchMenu(today, date);
  return (sampleMenu as { date: string; meals: Omit<Meal, 'id'>[] }[]).map((day) => ({
    date: day.date, meals: day.meals.map((m) => ({ ...m, id: `${day.date}/${m.kind}/${m.slot}` })),
  }));
}

export interface DayReviews { ratings: Map<string, Rating>; latest: Review[] }

/** Vrací null, když se hodnocení nepodařilo načíst. To není totéž jako žádné hodnocení. */
export async function loadReviews(day: MenuDay): Promise<DayReviews | null> {
  const ids = mains(day).map((m) => m.id);
  if (IS_SAMPLE) {
    return ids.includes(sampleId)
      ? { ratings: new Map([[sampleId, { average: 4.2, count: 17 }]]), latest: sampleReviews }
      : { ratings: new Map(), latest: [] };
  }
  try {
    const [ratings, latest] = await Promise.all([fetchRatings(ids), fetchReviews(ids, { limit: 5, withText: true })]);
    return { ratings, latest };
  } catch (error) {
    console.error(error);
    return null;
  }
}
