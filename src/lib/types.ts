export type MealKind = 'soup' | 'main' | 'supplement';

export interface Allergen { code: number; name: string }

export interface Meal {
  id: string;
  /** Číslo oběda (1, 2, …); jen u hlavních jídel. */
  slot: number | null;
  kind: MealKind;
  name: string;
  originalName: string;
  allergens: Allergen[];
}

export interface MenuDay { date: string; meals: Meal[] }

export interface Rating { average: number; count: number }

export type ReviewSort = 'nejnovejsi' | 'nejstarsi' | 'nejlepsi' | 'nejhorsi';

export interface Review {
  id: string;
  mealId: string;
  username: string;
  stars: number;
  text: string;
  createdAt: string;
  edited: boolean;
}

export interface DishStat { id: string; name: string; average: number; count: number; meal_id: string }

export interface Stats {
  average: number | null;
  count: number;
  /** Počty hodnocení s 1 až 5 hvězdami. */
  distribution: number[];
  best: DishStat[];
  worst: DishStat[];
  most: DishStat[];
  months: { month: string; average: number; count: number }[];
}
