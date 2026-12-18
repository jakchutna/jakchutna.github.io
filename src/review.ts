/** Hodnocení oběda: výběr jídla (jen když bylo z čeho vybírat), hvězdičky a nepovinný text. */
import { fetchDays } from './lib/api.ts';
import { capitalize, longDate, pragueToday } from './lib/dates.ts';
import { confirmAction } from './lib/dialog.ts';
import { czechError } from './lib/errors.ts';
import { esc } from './lib/html.ts';
import { mains, requestedDate } from './lib/menu.ts';
import { STAR } from './lib/rating.ts';
import { choiceQuestion, cleanBody } from './lib/reviews.ts';
import { rememberUser } from './lib/session.ts';
import { supabase } from './lib/supabase.ts';
import type { Meal } from './lib/types.ts';

const root = document.querySelector<HTMLElement>('[data-root]')!;
const verdicts = ['Nedalo se to jíst', 'Nic moc', 'Ujde to', 'Dobré', 'Výborné'];

interface Mine { id: string; meal_id: string; stars: number; body: string | null; hidden_at: string | null }

function message(title: string, text: string, actions: [label: string, href: string][], focus = false): void {
  root.className = 'notice';
  root.innerHTML = `<h1 tabindex="-1">${esc(title)}</h1><p>${esc(text)}</p><div class="notice__actions">${actions
    .map(([label, href], i) => `<a class="button${i ? ' button--quiet' : ''}" href="${esc(href)}">${esc(label)}</a>`).join('')}</div>`;
  if (focus) root.querySelector('h1')!.focus();
}

async function start(client: NonNullable<typeof supabase>): Promise<void> {
  const today = pragueToday();
  const date = requestedDate(location.search, today);
  const home: [string, string] = ['Zpět na oběd', date === today ? '/' : `/?datum=${date}`];
  if (date > today) return message('Na hodnocení je brzy', `Oběd na ${longDate(date).toLocaleLowerCase('cs')} půjde hodnotit v den výdeje.`, [home]);

  const [{ data: { session } }, days] = await Promise.all([client.auth.getSession(), fetchDays(`eq.${date}`)]);
  const meals = days[0] ? mains(days[0]) : [];
  if (!meals.length) return message('Není co hodnotit', 'Pro tenhle den nemáme žádné hlavní jídlo.', [['Dnešní oběd', '/']]);
  if (!session) {
    rememberUser(undefined);
    const back = encodeURIComponent(location.pathname + location.search);
    return message('Nejdřív se přihlas', 'Hodnotit můžou jen přihlášení. Ostatní uvidí jen tvoji přezdívku.', [['Přihlásit se', `/prihlaseni/?zpet=${back}`], ['Vytvořit účet', '/registrace/']]);
  }

  const userId = session.user.id;
  const [profile, own] = await Promise.all([
    client.from('profiles').select('username').eq('id', userId).single(),
    client.from('reviews').select('id,meal_id,stars,body,hidden_at').eq('user_id', userId).in('meal_id', meals.map((m) => m.id)),
  ]);
  if (profile.error) throw profile.error;
  if (own.error) throw own.error;
  if (!profile.data.username) return message('Zvol si přezdívku', 'Bez přezdívky hodnotit nejde.', [['Zvolit přezdívku', '/ucet/']]);
  form(client, date, home, meals, own.data as Mine[]);
}

function form(client: NonNullable<typeof supabase>, date: string, home: [string, string], meals: Meal[], mine: Mine[]): void {
  const wanted = Number(new URLSearchParams(location.search).get('obed'));
  let meal: Meal | undefined = meals.length === 1 ? meals[0] : meals.find((m) => m.slot === wanted);
  const review = () => mine.find((r) => r.meal_id === meal?.id);

  root.className = 'review';
  root.innerHTML = `<p class="hint">${esc(longDate(date))}</p>
    <h1>${meals.length === 1 ? esc(capitalize(meals[0]!.name)) : 'Jak ti chutnalo?'}</h1>
    <form>
      ${meals.length > 1 ? `<fieldset><legend>${esc(choiceQuestion(meals.map((m) => m.slot!)))}</legend><div class="choices">${meals.map((m) => `
        <label class="choice"><input type="radio" name="meal" value="${esc(m.id)}" required${m === meal ? ' checked' : ''}>
          <span class="hint">Oběd ${m.slot}</span><b>${esc(capitalize(m.name))}</b></label>`).join('')}</div></fieldset>` : ''}
      <fieldset><legend>Kolik hvězd?</legend><div class="star-input">${verdicts.map((v, i) => `
        <label title="${v}"><input type="radio" name="stars" value="${i + 1}" required><span class="sr">${i + 1} z 5: ${v}</span>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="${STAR}"/></svg></label>`).join('')}<output></output></div></fieldset>
      <label class="review__label" for="body">Chceš něco dodat?</label>
      <textarea id="body" name="body" maxlength="500" aria-describedby="body-info"></textarea>
      <p class="hint" id="body-info">Nepovinné. Piš o jídle a výdeji, ne o lidech z jídelny.</p>
      <p class="form-status" role="status"></p>
      <div class="notice__actions"><button class="button"></button><button class="button button--quiet" type="button" data-delete hidden>Smazat hodnocení</button></div>
    </form>`;

  const element = root.querySelector('form')!;
  const status = element.querySelector<HTMLElement>('.form-status')!;
  const submit = element.querySelector<HTMLButtonElement>('button:not([type])')!;
  const remove = element.querySelector<HTMLButtonElement>('[data-delete]')!;
  const text = element.querySelector('textarea')!;
  const starInputs = [...element.querySelectorAll<HTMLInputElement>('[name="stars"]')];
  const verdict = element.querySelector('output')!;
  const say = (value: string, kind = 'error') => { status.textContent = value; status.dataset.status = kind; };
  const showVerdict = () => { verdict.textContent = verdicts[Number(starInputs.find((i) => i.checked)?.value) - 1] ?? ''; };

  /** Naplní formulář dřívějším hodnocením. Rozepsané nové hodnocení při změně jídla nemaže. */
  let loaded: Mine | undefined;
  const sync = () => {
    const current = review();
    if (current || loaded) {
      starInputs.forEach((i) => { i.checked = Number(i.value) === current?.stars; });
      text.value = current?.body ?? '';
    }
    loaded = current;
    showVerdict();
    submit.textContent = current ? 'Uložit změny' : 'Odeslat hodnocení';
    submit.disabled = Boolean(current?.hidden_at);
    remove.hidden = !current || Boolean(current.hidden_at);
    if (current?.hidden_at) say('Tohle hodnocení skryl správce, upravit ho nejde.');
    else say(current ? 'Tohle jídlo už jsi hodnotil(a). Můžeš hodnocení upravit.' : '', 'ok');
  };
  sync();

  element.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name === 'meal') { meal = meals.find((m) => m.id === input.value); sync(); }
    if (input.name === 'stars') showVerdict();
  });

  element.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!meal) return;
    const values = { stars: Number(new FormData(element).get('stars')), body: cleanBody(text.value) };
    const current = review();
    submit.disabled = true;
    say('Ukládáme…', 'ok');
    const { data, error } = current
      ? await client.from('reviews').update(values).eq('id', current.id).select('id')
      : await client.from('reviews').insert({ meal_id: meal.id, ...values }).select('id');
    submit.disabled = false;
    if (error?.code === '23505') return say('Tohle jídlo už jsi hodnotil(a) jinde. Načti stránku znovu a hodnocení uprav.');
    if (error?.code === '42501') return say('Tohle jídlo teď hodnotit nejde.');
    if (error) return say(czechError(error));
    if (!data?.length) return say('Hodnocení se nepodařilo uložit. Načti stránku znovu.');
    message(current ? 'Změny jsou uložené' : 'Díky, máme to!', `${capitalize(meal.name)}: ${values.stars} z 5 hvězd.`, [['Co píšou ostatní', `/jidlo/?id=${meal.id}`], home], true);
  });

  remove.addEventListener('click', async () => {
    const current = review();
    if (!current || !await confirmAction('Smazat hodnocení?', 'Hvězdičky i text zmizí.', 'Smazat')) return;
    remove.disabled = true;
    const { error } = await client.from('reviews').delete().eq('id', current.id);
    remove.disabled = false;
    if (error) return say(czechError(error));
    message('Hodnocení je smazané', 'Jídlo můžeš kdykoli ohodnotit znovu.', [home], true);
  });
}

if (!supabase) message('Hodnocení zatím připravujeme', 'Jídelníček si můžeš prohlížet už teď.', [['Dnešní oběd', '/']]);
else {
  try { await start(supabase); } catch (error) {
    console.error(error);
    message('Tohle se nepodařilo načíst', czechError(error), [['Zkusit znovu', location.pathname + location.search]]);
  }
}
root.removeAttribute('aria-busy');
