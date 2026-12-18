/**
 * Jediné místo, odkud web bere data. Ve fázi 3 se vnitřek nahradí dotazy do Supabase.
 * Jídla jsou skutečná (strava.cz, zařízení 3198), hodnocení a recenze jsou VYMYŠLENÉ.
 */
import type { Meal, MenuDay, Rating, Review } from '../lib/types.ts';
import sampleMenu from './sample-menu.json';

export const IS_SAMPLE = true;
/** Strava.cz název jídelny neposílá, proto je zadaný ručně. */
export const CAFETERIA_NAME = 'Gymnázium Turnov';

const ratings: Record<string, Rating> = { '2026-12-18/1': { average: 4.2, count: 17 } };

const reviews: Review[] = [
  { username: 'knedlikova_vila', stars: 5, text: 'Konečně pořádně ochucené. Přidal bych si klidně dvakrát.', date: '2026-12-18', mealName: 'masová směs po dalmatinsku, těstoviny' },
  { username: 'treti_lavice', stars: 4, text: 'Maso dobré, těstoviny trochu rozvařené.', date: '2026-12-18', mealName: 'masová směs po dalmatinsku, těstoviny' },
  { username: 'hlad_po_telaku', stars: 3, text: 'Ve 12:15 už bylo vlažné, jinak v pohodě.', date: '2026-12-18', mealName: 'masová směs po dalmatinsku, těstoviny' },
];

export async function loadMenu(): Promise<MenuDay[]> {
  return sampleMenu as MenuDay[];
}

export const ratingFor = (date: string, meal: Meal): Rating | null => ratings[`${date}/${meal.slot}`] ?? null;

export const reviewsFor = (date: string): Review[] => reviews.filter((r) => r.date === date);
