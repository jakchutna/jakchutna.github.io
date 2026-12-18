export type MealKind = 'soup' | 'main' | 'supplement';

export interface Allergen { code: number; name: string }

export interface Meal {
  /** Číslo oběda (1, 2, …); jen u hlavních jídel. */
  slot: number | null;
  kind: MealKind;
  name: string;
  originalName: string;
  allergens: Allergen[];
}

export interface MenuDay { date: string; meals: Meal[] }

export interface Rating { average: number; count: number }

export interface Review {
  username: string;
  stars: number;
  text: string;
  date: string;
  mealName: string;
}
