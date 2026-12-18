import { capitalize } from './dates.ts';
import { esc } from './html.ts';
import { formatAverage } from './rating.ts';
import type { Stats } from './types.ts';

const W = 640, H = 240, LEFT = 28, RIGHT = 24, TOP = 16, BOTTOM = 54;

/** Všechny měsíce mezi prvním a posledním, i ty bez hodnocení (prázdniny). */
export function monthRange(first: string, last: string): string[] {
  const result: string[] = [];
  let [year, month] = first.split('-').map(Number) as [number, number];
  for (let key = first; key <= last && result.length < 600; key = `${year}-${String(month).padStart(2, '0')}`) {
    result.push(key);
    if (++month > 12) { month = 1; year++; }
  }
  return result;
}

export const monthName = (key: string, month: 'long' | 'numeric' = 'long') =>
  capitalize(new Intl.DateTimeFormat('cs-CZ', { month, year: 'numeric', timeZone: 'UTC' }).format(new Date(`${key}-15T12:00:00Z`)));

/** Vývoj průměru po měsících. Měsíc bez hodnocení čáru přeruší, nekreslí se jako nula. */
export function monthlyChart(months: Stats['months']): string {
  const keys = monthRange(months[0]!.month, months.at(-1)!.month);
  const byKey = new Map(months.map((m) => [m.month, m]));
  const x = (i: number) => LEFT + (keys.length === 1 ? 0.5 : i / (keys.length - 1)) * (W - LEFT - RIGHT);
  const y = (v: number) => TOP + (5 - v) / 4 * (H - TOP - BOTTOM);
  let path = '', open = false;
  const points: string[] = [];
  keys.forEach((key, i) => {
    const m = byKey.get(key);
    if (!m) { open = false; return; }
    path += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(m.average).toFixed(1)}`;
    open = true;
    const label = `${monthName(key)}: ${formatAverage(m.average)} z 5, ${m.count} hodnocení`;
    const last = key === keys.at(-1);
    points.push(`<g class="chart__point" tabindex="0" role="img" aria-label="${esc(label)}" data-tip="${esc(label)}">
      <circle class="chart__hit" cx="${x(i).toFixed(1)}" cy="${y(m.average).toFixed(1)}" r="16"/>
      <circle class="chart__dot" cx="${x(i).toFixed(1)}" cy="${y(m.average).toFixed(1)}" r="5"/>
      ${last ? `<text class="chart__value" x="${x(i).toFixed(1)}" y="${(y(m.average) - 12).toFixed(1)}" text-anchor="middle">${formatAverage(m.average)}</text>` : ''}</g>`);
  });
  const step = Math.ceil(keys.length / 4);
  const ticks = keys.map((key, i) => (keys.length - 1 - i) % step ? '' :
    `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="${keys.length > 1 && i === keys.length - 1 ? 'end' : 'middle'}">${esc(monthName(key, 'numeric'))}</text>`).join('');
  const grid = [1, 2, 3, 4, 5].map((v) => `<line x1="${LEFT}" x2="${W - RIGHT}" y1="${y(v)}" y2="${y(v)}"/><text x="${LEFT - 10}" y="${y(v)}" dominant-baseline="central" text-anchor="end">${v}</text>`).join('');
  return `<figure class="chart"><div class="chart__box"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Průměrné hodnocení po měsících, stupnice 1 až 5 hvězd">
      <g class="chart__grid">${grid}${ticks}</g><path class="chart__line" d="${path}"/>${points.join('')}</svg><p class="chart__tip" hidden></p></div>
    <details><summary>Zobrazit jako tabulku</summary><table><thead><tr><th>Měsíc</th><th>Průměr</th><th>Hodnocení</th></tr></thead>
      <tbody>${[...months].reverse().map((m) => `<tr><td>${esc(monthName(m.month))}</td><td>${formatAverage(m.average)}</td><td>${m.count}</td></tr>`).join('')}</tbody></table></details></figure>`;
}

/** Popisek u bodu pro myš, dotyk i klávesnici. */
export function attachTips(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.chart__box').forEach((box) => {
    const tip = box.querySelector<HTMLElement>('.chart__tip')!;
    box.querySelectorAll<SVGGElement>('[data-tip]').forEach((point) => {
      const show = () => {
        tip.textContent = point.dataset.tip!;
        tip.hidden = false;
        const dot = point.querySelector('.chart__dot')!.getBoundingClientRect(), frame = box.getBoundingClientRect();
        const center = dot.left + dot.width / 2 - frame.left;
        tip.style.left = `${Math.max(0, Math.min(frame.width - tip.offsetWidth, center - tip.offsetWidth / 2))}px`;
        const above = dot.top - frame.top - tip.offsetHeight - 10;
        tip.style.top = `${above >= 0 ? above : dot.bottom - frame.top + 10}px`;
      };
      const hide = () => { tip.hidden = true; };
      point.addEventListener('pointerenter', show);
      point.addEventListener('pointerleave', hide);
      point.addEventListener('focus', show);
      point.addEventListener('blur', hide);
    });
  });
}
