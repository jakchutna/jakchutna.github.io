/** Statistiky jídelny. Všechna čísla spočítá databáze jedním dotazem. */
import { CAFETERIA_NAME } from './data/cafeteria.ts';
import { fetchStats } from './lib/api.ts';
import { attachTips, monthlyChart } from './lib/chart.ts';
import { supabaseConfig } from './lib/config.ts';
import { capitalize } from './lib/dates.ts';
import { esc } from './lib/html.ts';
import { formatAverage, stars } from './lib/rating.ts';
import type { DishStat, Stats } from './lib/types.ts';

const root = document.querySelector<HTMLElement>('[data-root]')!;

const board = (title: string, dishes: DishStat[], empty: string) => `<section class="board">
  <h2>${title}</h2>
  ${dishes.length ? `<ol>${dishes.map((d) => `<li><a href="/jidlo/?id=${d.meal_id}">${esc(capitalize(d.name))}</a>
    <p class="rating">${stars(d.average)} <strong>${formatAverage(d.average)}</strong><span class="sr">z 5 hvězd,</span> <span class="rating__count">${d.count} hodnocení</span></p></li>`).join('')}</ol>` : `<p class="hint">${empty}</p>`}
</section>`;

function render(stats: Stats): void {
  if (!stats.count || stats.average === null) {
    root.innerHTML = '<p>Zatím nikdo nic neohodnotil. Až přibudou první hodnocení, najdeš tu žebříčky i vývoj po měsících.</p><p class="stats-action"><a class="button" href="/">Ohodnotit dnešní oběd</a></p>';
    return;
  }
  const most = Math.max(...stats.distribution);
  root.innerHTML = `<div class="stats-top">
      <section aria-label="Celkové hodnocení">
        <p>${esc(CAFETERIA_NAME)}</p>
        <p class="stats-hero">${formatAverage(stats.average)}</p>
        ${stars(stats.average)}
        <p class="hint">průměr z 5 hvězd, ${stats.count} hodnocení</p>
      </section>
      <section><h2>Kolik hvězd dáváte</h2>
        <ul class="bars">${stats.distribution.map((count, i) => ({ count, value: i + 1 })).reverse().map(({ count, value }) => `<li>
          <span>${value}<span class="sr"> z 5 hvězd:</span></span><span class="bars__track"><span style="width:${count / most * 100}%"></span></span><span>${count}<span class="sr"> hodnocení</span></span></li>`).join('')}</ul>
      </section>
    </div>
    <div class="boards">
      ${board('Nejlepší jídla', stats.best, 'Do žebříčku se jídlo dostane od 3 hodnocení.')}
      ${board('Nejhorší jídla', stats.worst, 'Zatím tu není dost jídel aspoň se 3 hodnoceními.')}
      ${board('Nejvíc hodnocená', stats.most, '')}
    </div>
    <p class="hint">Nejlepší a nejhorší jídla vybíráme z těch, která mají aspoň 3 hodnocení. Stejná jídla z různých dnů počítáme dohromady.</p>
    <section class="stats-months"><h2>Vývoj po měsících</h2>${monthlyChart(stats.months)}</section>`;
  attachTips(root);
}

if (!supabaseConfig) root.innerHTML = '<p>Statistiky zatím připravujeme.</p>';
else {
  try { render(await fetchStats()); } catch (error) {
    console.error(error);
    root.innerHTML = '<p>Statistiky se nepodařilo načíst. Zkontroluj připojení a zkus to znovu.</p><p class="stats-action"><a class="button" href="">Zkusit znovu</a></p>';
  }
}
root.removeAttribute('aria-busy');
