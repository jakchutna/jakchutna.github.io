import { CAFETERIA_NAME, IS_SAMPLE, loadMenu, ratingFor, reviewsFor } from './data/source.ts';
import { capitalize, longDate, pragueToday, shortDate, weekday } from './lib/dates.ts';
import { esc } from './lib/html.ts';
import { findDay, mains, nextDay, ofKind, relativeLabel, requestedDate } from './lib/menu.ts';
import { ratingLine, stars } from './lib/rating.ts';
import type { Meal, MenuDay } from './lib/types.ts';

const target = document.querySelector<HTMLElement>('#menu')!;

/** Ve vývoji lze dnešek předstírat pomocí ?dnes=RRRR-MM-DD. */
const simulated = import.meta.env.DEV ? new URLSearchParams(location.search).get('dnes') : null;
const today = simulated ?? pragueToday();

function allergens(meal: Meal): string {
  if (!meal.allergens.length) return '';
  const items = meal.allergens.map((a) => `<li><b>${a.code}</b> ${esc(a.name)}</li>`).join('');
  return `<details class="allergens"><summary>Alergeny ${meal.allergens.map((a) => a.code).join(', ')}</summary><ul>${items}</ul></details>`;
}

function mainCourse(meal: Meal, date: string, only: boolean): string {
  const label = only ? 'Hlavní jídlo' : `Oběd ${meal.slot}`;
  const action = date > today
    ? '<p class="cell__later">Hodnotit půjde v den výdeje.</p>'
    : `<a class="button" href="/hodnoceni/?datum=${date}&amp;obed=${meal.slot}" aria-label="Ohodnotit: ${esc(meal.name)}">Ohodnotit</a>`;
  return `<article class="cell cell--main">
    <p class="cell__label">${label}</p>
    <h2 class="cell__name">${esc(capitalize(meal.name))}</h2>
    ${date > today ? '' : ratingLine(ratingFor(date, meal))}
    ${allergens(meal)}
    ${action}
  </article>`;
}

function side(meal: Meal, label: string, cls: string): string {
  return `<article class="cell ${cls}">
    <p class="cell__label">${label}</p>
    <h2 class="cell__name">${esc(capitalize(meal.name))}</h2>
    ${allergens(meal)}
  </article>`;
}

function tray(day: MenuDay): string {
  const courses = mains(day);
  const body = courses.length
    ? courses.map((m) => mainCourse(m, day.date, courses.length === 1)).join('')
    : '<p class="cell cell--main">Hlavní jídlo jídelna zatím nezveřejnila.</p>';
  return `<section class="tray" aria-label="Jídelníček">
    <div class="tray__mains">${body}</div>
    <div class="tray__sides">
      ${ofKind(day, 'soup').map((m) => side(m, 'Polévka', 'cell--soup')).join('')}
      ${ofKind(day, 'supplement').map((m) => side(m, 'K tomu', 'cell--extra')).join('')}
    </div>
  </section>`;
}

function dayPicker(days: MenuDay[], selected: string): string {
  const links = days.map((d) => {
    const current = d.date === selected ? ' aria-current="date"' : '';
    const href = d.date === today ? '/' : `/?datum=${d.date}`;
    return `<li><a href="${href}"${current}><span>${relativeLabel(d.date, today) ?? weekday(d.date)}</span> ${shortDate(d.date)}</a></li>`;
  });
  return `<nav class="days" aria-label="Výběr dne"><ul>${links.join('')}</ul></nav>`;
}

function missing(days: MenuDay[], date: string): string {
  const next = nextDay(days, date);
  const isToday = date === today;
  return `<div class="notice">
    <h2>${isToday ? 'Dnes se nevaří, nebo jídelníček chybí' : 'Pro tento den jídelníček nemáme'}</h2>
    <p>${next ? `Nejbližší známý oběd je ${esc(longDate(next.date).toLocaleLowerCase('cs'))}.` : 'Další jídelníček jídelna zatím nezveřejnila.'}</p>
    <div class="notice__actions">
      ${next ? `<a class="button" href="/?datum=${next.date}">Ukázat další oběd</a>` : ''}
      <a class="button button--quiet" href="/archiv/">Starší jídla</a>
    </div>
  </div>`;
}

function reviewList(date: string): string {
  const list = reviewsFor(date);
  if (!list.length) return '';
  return `<section class="reviews">
    <h2>Co na to ostatní</h2>
    <ul>${list.map((r) => `<li>
      <p class="reviews__meta">${stars(r.stars)}<span class="sr">${r.stars} z 5 hvězd</span> <b>${esc(r.username)}</b></p>
      <p>${esc(r.text)}</p>
    </li>`).join('')}</ul>
  </section>`;
}

function render(days: MenuDay[]): void {
  const date = requestedDate(location.search, today);
  const day = findDay(days, date);
  const relative = relativeLabel(date, today);
  document.title = `${relative === 'Dnes' ? 'Dnešní oběd' : `Oběd ${shortDate(date)}`} | JakChutná`;
  const upcoming = days.filter((d) => d.date >= today);
  target.innerHTML = `
    ${IS_SAMPLE ? '<p class="sample">Ukázka: jídla jsou skutečná, hodnocení a recenze jsou vymyšlené.</p>' : ''}
    <div class="day-head">
      <div>
        <h1 class="day-title">${esc(longDate(date))}</h1>
        <p class="day-place">${esc(CAFETERIA_NAME)}${day && relative ? `, ${relative.toLocaleLowerCase('cs')} k obědu` : ''}</p>
      </div>
      ${upcoming.length ? dayPicker(upcoming, date) : ''}
    </div>
    ${day ? tray(day) : missing(days, date)}
    ${reviewList(date)}`;
}

try {
  render(await loadMenu(today, requestedDate(location.search, today)));
} catch (error) {
  console.error(error);
  target.innerHTML = `<div class="notice"><h1>Jídelníček se nepodařilo načíst</h1>
    <p>Zkontroluj připojení a zkus to znovu.</p><a class="button" href="">Načíst znovu</a></div>`;
} finally {
  target.removeAttribute('aria-busy');
}
