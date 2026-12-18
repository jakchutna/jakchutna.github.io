import { esc } from './html.ts';
import type { Rating } from './types.ts';

export const STAR = 'M10 1.8 12.5 7 18.2 7.8 14.1 11.8 15.1 17.5 10 14.8 4.9 17.5 5.9 11.8 1.8 7.8 7.5 7Z';
const row = (cls: string) =>
  `<svg class="${cls}" viewBox="0 0 100 20" aria-hidden="true">${[0, 20, 40, 60, 80]
    .map((x) => `<path transform="translate(${x})" d="${STAR}"/>`).join('')}</svg>`;

export const formatAverage = (value: number) => value.toLocaleString('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function stars(value: number): string {
  const percent = Math.max(0, Math.min(100, value * 20));
  return `<span class="stars">${row('stars__empty')}<span class="stars__fill" style="width:${percent}%">${row('stars__full')}</span></span>`;
}

/** Chybějící hodnocení není nula: ukážeme text místo hvězd. */
export function ratingLine(rating: Rating | null, href?: string): string {
  if (!rating || rating.count === 0) return '<p class="rating rating--none">Zatím bez hodnocení</p>';
  const average = formatAverage(rating.average);
  const count = `${esc(rating.count)} hodnocení`;
  return `<p class="rating">${stars(rating.average)} <strong>${average}</strong><span class="sr">z 5 hvězd,</span> ${href ? `<a class="rating__count" href="${esc(href)}">${count}</a>` : `<span class="rating__count">${count}</span>`}</p>`;
}

/** Společný průměr za více dnů, vážený počtem hodnocení. */
export function totalRating(ratings: Rating[]): Rating | null {
  const count = ratings.reduce((sum, r) => sum + r.count, 0);
  return count ? { count, average: ratings.reduce((sum, r) => sum + r.average * r.count, 0) / count } : null;
}
