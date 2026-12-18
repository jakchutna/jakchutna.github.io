import { capitalize, shortDateTime } from './dates.ts';
import { esc } from './html.ts';
import { stars } from './rating.ts';
import type { Meal, Review } from './types.ts';

const words = ['jedničku', 'dvojku', 'trojku', 'čtyřku', 'pětku'];

/** „Měl jsi jedničku nebo dvojku?“, složené podle toho, co se ten den opravdu vařilo. */
export function choiceQuestion(slots: number[]): string {
  const names = slots.map((n) => words[n - 1] ?? `oběd ${n}`);
  if (names.length === 2) return `Měl jsi ${names[0]} nebo ${names[1]}?`;
  return `Měl jsi ${names.slice(0, -1).join(', ')}, nebo ${names.at(-1)}?`;
}

/** Text recenze pro databázi: prázdný znamená „bez textu“. */
export const cleanBody = (text: string): string | null => text.trim() || null;

/** Kam se vrátit po přihlášení; jen stránky tohoto webu. */
export function safeReturn(search: string, origin: string): string | null {
  const value = new URLSearchParams(search).get('zpet');
  if (!value) return null;
  try {
    const url = new URL(value, origin);
    return url.origin === origin ? url.pathname + url.search : null;
  } catch { return null; }
}

/** U dvou jídel za den připíše, které recenze hodnotí. */
export function reviewItem(review: Review, meals: Meal[] = []): string {
  const meal = meals.length > 1 ? meals.find((m) => m.id === review.mealId) : undefined;
  return `<li>
    <div class="reviews__meta">
      <p>${stars(review.stars)}<span class="sr">${review.stars} z 5 hvězd</span> <b>${esc(review.username)}</b></p>
      <p class="hint"><time datetime="${esc(review.createdAt)}">${shortDateTime(review.createdAt)}</time>${review.edited ? ', upraveno' : ''}</p>
    </div>
    <div>${meal ? `<p class="hint">${esc(capitalize(meal.name))}</p>` : ''}${review.text ? `<p class="reviews__text">${esc(review.text)}</p>` : '<p class="hint">Bez textu</p>'}${review.id && review.text ? `<button class="link hint" type="button" data-report="${esc(review.id)}" aria-label="Nahlásit recenzi od ${esc(review.username)}">Nahlásit</button>` : ''}</div>
  </li>`;
}
