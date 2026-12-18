/**
 * Jediné místo, odkud web bere data: ze Supabase, a bez nastavení z ukázky.
 * V ukázce jsou jídla skutečná, ale hodnocení a recenze VYMYŠLENÉ.
 */
import { supabaseConfig } from '../lib/config.ts';
import { fetchMenu } from '../lib/menu-api.ts';
import type { Meal, MenuDay, Rating, Review } from '../lib/types.ts';
import sampleMenu from './sample-menu.json';

export const IS_SAMPLE = !supabaseConfig;
/** Strava.cz název jídelny neposílá, proto je zadaný ručně. */
export const CAFETERIA_NAME = 'Gymnázium Turnov';

const ratings: Record<string, Rating> = { '2026-12-18/1': { average: 4.2, count: 17 } };

const reviews: Review[] = [
  { username: 'knedlikova_vila', stars: 5, text: 'Konečně pořádně ochucené. Přidal bych si klidně dvakrát.', date: '2026-12-18', mealName: 'masová směs po dalmatinsku, těstoviny' },
  { username: 'treti_lavice', stars: 4, text: 'Maso dobré, těstoviny trochu rozvařené.', date: '2026-12-18', mealName: 'masová směs po dalmatinsku, těstoviny' },
  { username: 'hlad_po_telaku', stars: 3, text: 'Ve 12:15 už bylo vlažné, jinak v pohodě.', date: '2026-12-18', mealName: 'masová směs po dalmatinsku, těstoviny' },
];

export async function loadMenu(today: string, date: string): Promise<MenuDay[]> {
  return supabaseConfig ? fetchMenu(supabaseConfig, today, date) : sampleMenu as MenuDay[];
}

export const ratingFor = (date: string, meal: Meal): Rating | null => (IS_SAMPLE && ratings[`${date}/${meal.slot}`]) || null;

export const reviewsFor = (date: string): Review[] => (IS_SAMPLE ? reviews.filter((r) => r.date === date) : []);
