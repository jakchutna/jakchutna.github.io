/** Archiv: hledání podle názvu a procházení podle dne. */
import { fetchArchive, fetchRatings } from './lib/api.ts';
import { supabaseConfig } from './lib/config.ts';
import { capitalize, longDate, pragueToday } from './lib/dates.ts';
import { esc } from './lib/html.ts';
import type { MealRow } from './lib/menu.ts';
import { ratingLine } from './lib/rating.ts';
import type { Rating } from './lib/types.ts';

const PAGE = 40;
const today = pragueToday();
const form = document.querySelector<HTMLFormElement>('.filters')!;
const status = document.querySelector<HTMLElement>('[data-status]')!;
const results = document.querySelector<HTMLElement>('[data-results]')!;
const more = document.querySelector<HTMLButtonElement>('[data-more]')!;
const text = form.querySelector<HTMLInputElement>('[name="q"]')!;
const day = form.querySelector<HTMLInputElement>('[name="datum"]')!;

let rows: MealRow[] = [];
let ratings = new Map<string, Rating>();
let request = 0;

function show(): void {
  const days = new Map<string, MealRow[]>();
  for (const row of rows) days.set(row.date, [...(days.get(row.date) ?? []), row]);
  results.innerHTML = [...days].map(([date, meals]) => `<section class="archive-day">
    <h2><a href="/?datum=${date}">${esc(longDate(date))} ${date.slice(0, 4)}</a></h2>
    <ul>${meals.map((m) => m.kind === 'main'
      ? `<li><a href="/jidlo/?id=${m.id}">${esc(capitalize(m.name))}</a>${ratingLine(ratings.get(m.id) ?? null)}</li>`
      : `<li class="hint">Polévka: ${esc(m.name)}</li>`).join('')}</ul>
  </section>`).join('');
}

async function load(reset: boolean): Promise<void> {
  const current = ++request;
  const offset = reset ? 0 : rows.length;
  more.disabled = true;
  if (reset) status.textContent = 'Načítáme…';
  try {
    const found = await fetchArchive({ text: text.value, date: day.value, until: today, limit: PAGE + 1, offset });
    const page = found.slice(0, PAGE);
    const added = await fetchRatings(page.filter((m) => m.kind === 'main').map((m) => m.id));
    if (current !== request) return; // mezitím se změnilo hledání
    rows = reset ? page : [...rows, ...page];
    ratings = new Map([...(reset ? [] : ratings), ...added]);
    show();
    more.hidden = found.length <= PAGE;
    const filtered = Boolean(text.value.trim() || day.value);
    status.textContent = rows.length ? '' : day.value > today ? 'Tenhle den teprve přijde. Archiv ukazuje jen dnešek a dřívější dny.'
      : filtered ? 'Nic jsme nenašli. Zkus kratší slovo nebo jiný den.' : 'Archiv je zatím prázdný.';
  } catch (error) {
    console.error(error);
    if (current === request) status.textContent = 'Archiv se nepodařilo načíst. Zkontroluj připojení a zkus to znovu.';
  } finally {
    if (current === request) more.disabled = false;
  }
}

/** Hledání je v adrese, takže funguje odkaz i tlačítko Zpět. */
function remember(): void {
  const params = new URLSearchParams();
  if (text.value.trim()) params.set('q', text.value.trim());
  if (day.value) params.set('datum', day.value);
  history.replaceState(null, '', params.size ? `?${params}` : location.pathname);
}

if (!supabaseConfig) {
  form.hidden = true;
  status.textContent = 'Archiv zatím připravujeme.';
} else {
  const params = new URLSearchParams(location.search);
  text.value = params.get('q') ?? '';
  day.value = params.get('datum') ?? '';
  day.max = today;
  let timer = 0;
  const search = () => { clearTimeout(timer); remember(); void load(true); };
  form.addEventListener('submit', (event) => { event.preventDefault(); search(); });
  text.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(search, 300); });
  day.addEventListener('change', search);
  more.addEventListener('click', () => void load(false));
  void load(true);
}
