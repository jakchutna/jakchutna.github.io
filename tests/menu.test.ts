import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { addDays, longDate, pragueToday } from '../src/lib/dates.ts';
import { esc } from '../src/lib/html.ts';
import { czechError } from '../src/lib/errors.ts';
import { findDay, groupByDate, mains, nextDay, relativeLabel, requestedDate } from '../src/lib/menu.ts';
import { monthlyChart, monthRange } from '../src/lib/chart.ts';
import { ratingLine, totalRating } from '../src/lib/rating.ts';
import { choiceQuestion, cleanBody, reviewItem, safeReturn } from '../src/lib/reviews.ts';
import { fold, searchWords } from '../src/lib/search.ts';
import type { MenuDay } from '../src/lib/types.ts';

const days: MenuDay[] = JSON.parse(readFileSync(new URL('../src/data/sample-menu.json', import.meta.url), 'utf8'));

test('dnešek se počítá podle Prahy, ne podle UTC', () => {
  assert.equal(pragueToday(new Date('2026-12-18T23:30:00Z')), '2026-12-19');
  assert.equal(pragueToday(new Date('2026-07-01T22:30:00Z')), '2026-07-02');
});

test('data se formátují česky a přechází přes rok', () => {
  assert.equal(longDate('2026-12-18'), 'Pátek 18. prosince');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('oznámení „vaří se pouze oběd č.1“ není druhé jídlo', () => {
  assert.equal(mains(findDay(days, '2026-12-18')!).length, 1);
  assert.deepEqual(mains(findDay(days, '2027-01-05')!).map((m) => m.slot), [1, 2]);
});

test('další oběd přeskočí prázdniny', () => {
  assert.equal(nextDay(days, '2026-12-18')?.date, '2027-01-04');
  assert.equal(nextDay(days, '2027-01-08'), undefined);
});

test('popisek dne a datum z adresy', () => {
  assert.equal(relativeLabel('2027-01-05', '2027-01-04'), 'Zítra');
  assert.equal(relativeLabel('2027-01-06', '2027-01-04'), null);
  assert.equal(requestedDate('?datum=2027-01-05', '2026-12-18'), '2027-01-05');
  assert.equal(requestedDate('?datum=<script>', '2026-12-18'), '2026-12-18');
  assert.equal(requestedDate('?datum=2027-99-99', '2026-12-18'), '2026-12-18');
});

test('chybějící hodnocení se neukazuje jako nula', () => {
  assert.match(ratingLine(null), /Zatím bez hodnocení/);
  assert.match(ratingLine({ average: 4.2, count: 17 }), /4,2/);
});

test('text zvenku se escapuje', () => {
  assert.equal(esc('<img onerror="x">'), '&lt;img onerror=&quot;x&quot;&gt;');
});

test('řádky z databáze se složí po dnech a neznámé druhy se vynechají', () => {
  const row = { id: 'a', number: 1, original_name: 'x', allergens: [] };
  const result = groupByDate([
    { ...row, date: '2027-01-05', kind: 'main', number: 2, name: 'rizoto' },
    { ...row, date: '2027-01-05', kind: 'unknown', name: 'chléb' },
    { ...row, date: '2027-01-06', kind: 'soup', name: 'čočková' },
  ]);
  assert.deepEqual(result.map((d) => [d.date, d.meals.length, d.meals[0]!.slot]), [['2027-01-05', 1, 2], ['2027-01-06', 1, null]]);
});

test('chyby jsou česky a neprozrazují původní text', () => {
  assert.equal(czechError({ code: 'invalid_credentials' }), 'E-mail nebo heslo nesedí.');
  assert.equal(czechError({ code: 'P0001', message: 'username_too_soon' }), 'Přezdívku jde změnit jen jednou za den.');
  assert.match(czechError({ code: 'unexpected_failure', message: 'Error sending confirmation email' }), /na naší straně/);
  assert.match(czechError(new TypeError('Failed to fetch')), /Něco se nepovedlo/);
});

test('otázka na výběr jídla odpovídá skutečné nabídce', () => {
  assert.equal(choiceQuestion([1, 2]), 'Měl jsi jedničku nebo dvojku?');
  assert.equal(choiceQuestion([1, 3]), 'Měl jsi jedničku nebo trojku?');
  assert.equal(choiceQuestion([1, 2, 3]), 'Měl jsi jedničku, dvojku, nebo trojku?');
});

test('prázdný text recenze se ukládá jako žádný', () => {
  assert.equal(cleanBody('  \n '), null);
  assert.equal(cleanBody(' Dobré. '), 'Dobré.');
});

test('po přihlášení se nejde přesměrovat na cizí web', () => {
  const origin = 'https://jakchutna.github.io';
  const back = (path: string) => safeReturn(`?zpet=${encodeURIComponent(path)}`, origin);
  assert.equal(back('/hodnoceni/?datum=2027-01-05'), '/hodnoceni/?datum=2027-01-05');
  for (const bad of ['https://example.com/', '//example.com', '/\\\\example.com', 'javascript:alert(1)']) assert.equal(back(bad), null, bad);
  assert.equal(safeReturn('', origin), null);
});

test('recenze se vypisuje bezpečně', () => {
  const html = reviewItem({ id: 'r1', mealId: 'a', username: '<b>x', stars: 4, text: '<script>', createdAt: '2026-12-18T12:00:00Z', edited: true });
  assert.ok(!html.includes('<script>') && !html.includes('<b>x') && html.includes('upraveno'));
});

test('hledání nezávisí na diakritice a nepustí zástupné znaky', () => {
  assert.equal(fold('Kuřecí ŘÍZEK,  brambory'), 'kureci rizek brambory');
  assert.deepEqual(searchWords(' řízek*,%(x) '), ['rizek', 'x']);
  assert.deepEqual(searchWords('***'), []);
});

test('společný průměr je vážený a bez hodnocení neexistuje', () => {
  assert.deepEqual(totalRating([{ average: 5, count: 1 }, { average: 2, count: 3 }]), { count: 4, average: 2.75 });
  assert.equal(totalRating([]), null);
});

test('měsíc bez hodnocení graf přeruší', () => {
  assert.deepEqual(monthRange('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  const svg = monthlyChart([{ month: '2026-05', average: 4, count: 2 }, { month: '2026-06', average: 3, count: 1 }, { month: '2026-09', average: 5, count: 1 }]);
  assert.equal(svg.match(/class="chart__line" d="([^"]+)"/)![1]!.match(/M/g)!.length, 2);
  assert.ok(!svg.includes('NaN'));
});
