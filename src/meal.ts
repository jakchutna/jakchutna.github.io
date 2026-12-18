/** Stránka jednoho jídla: průměr a všechna hodnocení s řazením. */
import { fetchAppearances, fetchMeal, fetchRatings, fetchReviews } from './lib/api.ts';
import { supabaseConfig } from './lib/config.ts';
import { capitalize, longDate, pragueToday, shortDateTime } from './lib/dates.ts';
import { esc } from './lib/html.ts';
import { ratingLine, totalRating } from './lib/rating.ts';
import { attachReports } from './lib/report.ts';
import { reviewItem } from './lib/reviews.ts';
import type { ReviewSort } from './lib/types.ts';

const root = document.querySelector<HTMLElement>('[data-root]')!;
const PAGE = 30;
const sorts: [ReviewSort, string][] = [['nejnovejsi', 'Nejnovější'], ['nejstarsi', 'Nejstarší'], ['nejlepsi', 'Nejlepší hodnocení'], ['nejhorsi', 'Nejhorší hodnocení']];

function notice(title: string, text: string, label = 'Dnešní oběd', href = '/'): void {
  root.innerHTML = `<div class="notice"><h1>${esc(title)}</h1><p>${esc(text)}</p><a class="button" href="${esc(href)}">${esc(label)}</a></div>`;
}

async function start(): Promise<void> {
  const id = new URLSearchParams(location.search).get('id') ?? '';
  const meal = /^[0-9a-f-]{36}$/i.test(id) ? await fetchMeal(id) : null;
  if (!meal || meal.kind === 'unknown') return notice('Tohle jídlo neznáme', 'Odkaz je nejspíš starý nebo neúplný.');
  const days = meal.dish_id ? await fetchAppearances(meal.dish_id) : [];
  const ratings = await fetchRatings([...new Set([meal.id, ...days.map((d) => d.id)])]);
  const rating = ratings.get(meal.id) ?? null;
  const name = capitalize(meal.name);
  document.title = `${name} | JakChutná`;
  const canReview = meal.active && meal.kind === 'main' && meal.date <= pragueToday();

  root.innerHTML = `<div class="meal-head">
      <p><a href="/?datum=${meal.date}">${esc(longDate(meal.date))} ${meal.date.slice(0, 4)}</a></p>
      <h1>${esc(name)}</h1>
      ${ratingLine(rating)}
      ${meal.active ? '' : '<p class="hint">Jídelna tohle jídlo nakonec stáhla z jídelníčku.</p>'}
      ${canReview ? `<a class="button" href="/hodnoceni/?datum=${meal.date}&amp;obed=${meal.number}">Ohodnotit</a>` : ''}
    </div>
    ${rating ? `<section class="reviews">
      <div class="reviews__bar"><h2>Hodnocení</h2><label>Řadit <select>${sorts.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label></div>
      <ul></ul>
      <p class="form-status" role="status"></p>
      <button class="button button--quiet" type="button" hidden>Další hodnocení</button>
    </section>` : ''}
    ${days.length > 1 ? `<section class="history">
      <h2>Kdy se vařilo</h2>
      <div class="history__total"><p>Dohromady (vařilo se ${days.length}×)</p>${ratingLine(totalRating([...ratings.values()]))}</div>
      <ul>${days.map((d) => `<li><a href="/jidlo/?id=${d.id}"${d.id === meal.id ? ' aria-current="page"' : ''}>${shortDateTime(`${d.date}T12:00:00Z`)}</a>${ratingLine(ratings.get(d.id) ?? null)}</li>`).join('')}</ul>
    </section>` : ''}`;
  if (!rating) return;

  const list = root.querySelector('.reviews ul')!;
  const select = root.querySelector('select')!;
  const more = root.querySelector<HTMLButtonElement>('.reviews button')!;
  const status = root.querySelector<HTMLElement>('.form-status')!;
  attachReports(list as HTMLElement);
  let offset = 0;
  let request = 0;
  const load = async (reset: boolean) => {
    const current = ++request;
    if (reset) offset = 0;
    more.disabled = true;
    try {
      const reviews = await fetchReviews([meal.id], { sort: select.value as ReviewSort, limit: PAGE + 1, offset });
      if (current !== request) return; // mezitím se změnilo řazení
      const html = reviews.slice(0, PAGE).map((r) => reviewItem(r)).join('');
      if (reset) list.innerHTML = html; else list.insertAdjacentHTML('beforeend', html);
      offset += PAGE;
      more.hidden = reviews.length <= PAGE;
      status.textContent = '';
    } catch (error) {
      console.error(error);
      if (current === request) status.textContent = 'Hodnocení se nepodařilo načíst. Zkus to znovu.';
    } finally {
      more.disabled = false;
    }
  };
  select.addEventListener('change', () => void load(true));
  more.addEventListener('click', () => void load(false));
  await load(true);
}

if (!supabaseConfig) notice('Hodnocení zatím připravujeme', 'Jídelníček si můžeš prohlížet už teď.');
else {
  try { await start(); } catch (error) {
    console.error(error);
    notice('Jídlo se nepodařilo načíst', 'Zkontroluj připojení a zkus to znovu.', 'Zkusit znovu', location.pathname + location.search);
  }
}
root.removeAttribute('aria-busy');
