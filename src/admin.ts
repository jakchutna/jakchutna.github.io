/** Správa webu. O právech rozhoduje databáze, tahle stránka jen zobrazuje, co vrátí. */
import { capitalize, shortDateTime } from './lib/dates.ts';
import { confirmAction } from './lib/dialog.ts';
import { esc } from './lib/html.ts';
import { stars } from './lib/rating.ts';
import { supabase } from './lib/supabase.ts';

const root = document.querySelector<HTMLElement>('[data-root]')!;
const reasons: Record<string, string> = { personal_attack: 'osobní útok', vulgar: 'vulgární', spam: 'spam', other: 'jiné' };
const STALE_HOURS = 36;

interface AdminReview {
  id: string; stars: number; body: string | null; username: string | null; meal_id: string; meal_name: string; meal_date: string;
  reports: { reason: string; note: string | null; created_at: string }[];
}
interface Run { created_at: string; ok: boolean; error: string | null; issues: string[]; summary: Record<string, number>; cafeterias: { name: string } }
interface Cafeteria { id: number; strava_id: string; name: string; active: boolean }
interface Pair { a: string; a_name: string; b: string; b_name: string }
interface Linked { id: string; name: string; meals: { id: string; date: string; name: string }[] }

const when = (timestamp: string) => new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(timestamp));
const day = (date: string) => shortDateTime(`${date}T12:00:00Z`);
const adminErrors: Record<string, string> = { '42501': 'Na tohle nemáš právo.', '23505': 'Jídelna s tímhle číslem už existuje.', '23514': 'Číslo jídelny smí mít jen číslice a název nesmí být prázdný.' };

async function start(client: NonNullable<typeof supabase>): Promise<void> {
  const { data: { session } } = await client.auth.getSession();
  if (!session) { location.replace('/prihlaseni/?zpet=/sprava/'); return; }
  const role = await client.from('user_roles').select('role').eq('user_id', session.user.id).maybeSingle();
  if (role.error) throw role.error;
  if (role.data?.role !== 'admin') {
    root.innerHTML = '<p>Sem můžou jen správci.</p><p class="stats-action"><a class="button" href="/">Dnešní oběd</a></p>';
    return;
  }

  const call = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await client.rpc(name, args);
    if (error) throw error;
    return data as T;
  };

  root.innerHTML = `<p class="form-status" data-message role="status"></p>` + ([
    ['reported', 'Nahlášené recenze'], ['import', 'Import jídelníčku'], ['usage', 'Provoz'], ['similar', 'Podobná jídla'],
    ['linked', 'Jídla vařená víckrát'], ['hidden', 'Skryté recenze'], ['cafeterias', 'Jídelny'],
  ] as const).map(([key, title]) => `<section class="admin"><h2>${title}</h2>
    ${key === 'linked' ? '<label class="admin__search">Hledat <input type="search" data-linked-search maxlength="60"></label>' : ''}
    <div data-section="${key}"><p class="loading">Načítáme…</p></div></section>`).join('');
  const message = root.querySelector<HTMLElement>('[data-message]')!;
  const say = (text: string, kind = 'ok') => { message.textContent = text; message.dataset.status = kind; };

  const reviewRow = (r: AdminReview, hidden: boolean) => `<li>
    <p><b>${esc(r.username ?? 'bez přezdívky')}</b> ${stars(r.stars)}<span class="sr">${r.stars} z 5 hvězd</span></p>
    <p class="hint"><a href="/jidlo/?id=${esc(r.meal_id)}">${esc(capitalize(r.meal_name))}</a>, ${day(r.meal_date)}</p>
    <p class="reviews__text">${r.body ? esc(r.body) : 'Bez textu'}</p>
    ${r.reports.map((x) => `<p class="hint">Nahlášeno ${when(x.created_at)}: ${esc(reasons[x.reason] ?? x.reason)}${x.note ? `, „${esc(x.note)}“` : ''}</p>`).join('')}
    <div class="notice__actions">${hidden
      ? `<button class="button button--quiet" type="button" data-do="show" data-id="${esc(r.id)}">Znovu zveřejnit</button>`
      : `<button class="button" type="button" data-do="hide" data-id="${esc(r.id)}">Skrýt recenzi</button><button class="button button--quiet" type="button" data-do="show" data-id="${esc(r.id)}">Nechat být</button>`}</div></li>`;

  const sections: Record<string, () => Promise<string>> = {
    reported: async () => {
      const list = await call<AdminReview[]>('admin_reviews', { p_filter: 'reported' });
      return list.length ? `<ul class="admin__list">${list.map((r) => reviewRow(r, false)).join('')}</ul>` : '<p>Nic nečeká na vyřízení.</p>';
    },
    hidden: async () => {
      const list = await call<AdminReview[]>('admin_reviews', { p_filter: 'hidden' });
      return list.length ? `<ul class="admin__list">${list.map((r) => reviewRow(r, true)).join('')}</ul>` : '<p>Žádná recenze není skrytá.</p>';
    },
    import: async () => {
      const { data, error } = await client.from('import_runs').select('created_at,ok,error,issues,summary,cafeterias(name)')
        .order('created_at', { ascending: false }).limit(14).overrideTypes<Run[], { merge: false }>();
      if (error) throw error;
      const good = data.find((r) => r.ok);
      const stale = !good || Date.now() - Date.parse(good.created_at) > STALE_HOURS * 3_600_000;
      return `${stale ? `<p class="admin__alert">${good ? `Poslední úspěšný import je z ${when(good.created_at)}.` : 'Zatím žádný import neproběhl.'} Zkontroluj záložku Actions na GitHubu.</p>` : ''}
        <ul class="admin__list">${data.map((r) => `<li><p><b>${r.ok ? 'V pořádku' : 'Selhalo'}</b> ${when(r.created_at)}, ${esc(r.cafeterias.name)}</p>
          ${r.ok && r.summary.added !== undefined ? `<p class="hint">Nových ${Number(r.summary.added)}, upravených ${Number(r.summary.updated)}, stažených ${Number(r.summary.withdrawn)}</p>` : ''}
          ${r.error ? `<p>${esc(r.error)}</p>` : ''}${r.issues.map((i) => `<p>Pozor: ${esc(i)}</p>`).join('')}</li>`).join('')}</ul>`;
    },
    usage: async () => {
      const u = await call<Record<string, number>>('admin_usage');
      return `<dl class="admin__numbers">${[['Uživatelé', u.users, `${u.users_week} nových za týden`], ['Hodnocení', u.reviews, `${u.reviews_week} za týden od ${u.reviewers_week} lidí`],
        ['Otevřená nahlášení', u.reports_open, `${u.hidden} skrytých recenzí`], ['Jídla v databázi', u.meals, 'včetně polévek a doplňků']]
        .map(([label, value, note]) => `<div><dt>${label}</dt><dd>${value}</dd><dd class="hint">${note}</dd></div>`).join('')}</dl>`;
    },
    similar: async () => {
      const pairs = await call<Pair[]>('admin_similar_dishes');
      return pairs.length ? `<p class="hint">Spojená jídla mají společnou historii a statistiky. Hodnocení jednotlivých dnů zůstanou.</p><ul class="admin__list">${pairs.map((p) => `<li>
        <p><b>${esc(capitalize(p.a_name))}</b></p><p><b>${esc(capitalize(p.b_name))}</b></p>
        <div class="notice__actions"><button class="button" type="button" data-do="merge" data-id="${esc(p.a)}" data-other="${esc(p.b)}">Je to stejné jídlo</button>
        <button class="button button--quiet" type="button" data-do="distinct" data-id="${esc(p.a)}" data-other="${esc(p.b)}">Jsou různá</button></div></li>`).join('')}</ul>` : '<p>Žádná podobná jídla k posouzení.</p>';
    },
    linked: async () => {
      const list = await call<Linked[]>('admin_linked_dishes', { p_search: root.querySelector<HTMLInputElement>('[data-linked-search]')!.value });
      return list.length ? list.map((d) => `<details class="admin__dish"><summary>${esc(capitalize(d.name))} (${d.meals.length}×)</summary><ul class="admin__list">${d.meals.map((m) => `<li>
        <p>${day(m.date)}: ${esc(m.name)}</p><button class="link" type="button" data-do="detach" data-id="${esc(m.id)}">Oddělit tento den</button></li>`).join('')}</ul></details>`).join('') : '<p>Nic jsme nenašli.</p>';
    },
    cafeterias: async () => {
      const { data, error } = await client.from('cafeterias').select('id,strava_id,name,active').order('id').overrideTypes<Cafeteria[], { merge: false }>();
      if (error) throw error;
      const form = (c?: Cafeteria) => `<form class="admin__cafeteria" data-cafeteria="${c?.id ?? ''}">
        <label>Číslo na strava.cz <input name="strava" inputmode="numeric" pattern="[0-9]{1,10}" required value="${esc(c?.strava_id ?? '')}"${c ? ' readonly' : ''}></label>
        <label>Název <input name="name" required maxlength="100" value="${esc(c?.name ?? '')}"></label>
        <label class="option"><input type="checkbox" name="active"${c?.active === false ? '' : ' checked'}> Stahovat jídelníček</label>
        <button class="button button--quiet">${c ? 'Uložit' : 'Přidat jídelnu'}</button></form>`;
      return `<p class="hint">Přidané jídelny se začnou stahovat, web ale zatím ukazuje jen Gymnázium Turnov.</p>${data.map(form).join('')}<h3>Nová jídelna</h3>${form()}`;
    },
  };

  const refresh = (...keys: string[]) => Promise.all(keys.map(async (key) => {
    const box = root.querySelector<HTMLElement>(`[data-section="${key}"]`)!;
    try { box.innerHTML = await sections[key]!(); } catch (error) {
      console.error(error);
      box.innerHTML = '<p>Nepodařilo se načíst.</p>';
    }
  }));

  const act = async (work: () => Promise<unknown>, done: string, ...keys: string[]) => {
    try { await work(); } catch (error) {
      console.error(error);
      say(adminErrors[(error as { code?: string }).code ?? ''] ?? 'Nepovedlo se. Zkus to znovu.', 'error');
      message.scrollIntoView({ block: 'center' });
      return;
    }
    await refresh(...keys);
    say(done);
  };

  root.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-do]');
    if (!button) return;
    const { do: action, id, other } = button.dataset;
    button.disabled = true;
    if (action === 'hide') await act(() => call('admin_moderate_review', { p_review: id, p_hide: true }), 'Recenze je skrytá.', 'reported', 'hidden', 'usage');
    if (action === 'show') await act(() => call('admin_moderate_review', { p_review: id, p_hide: false }), 'Recenze zůstává veřejná.', 'reported', 'hidden', 'usage');
    if (action === 'distinct') await act(() => call('admin_mark_distinct', { p_a: id, p_b: other }), 'Jídla zůstanou oddělená.', 'similar');
    if (action === 'detach') await act(() => call('admin_detach_meal', { p_meal: id }), 'Den je oddělený jako samostatné jídlo.', 'linked', 'similar');
    if (action === 'merge' && await confirmAction('Spojit jídla?', 'Zpátky je půjde oddělit jen po jednotlivých dnech.', 'Spojit')) {
      await act(() => call('admin_merge_dishes', { p_from: other, p_into: id }), 'Jídla jsou spojená.', 'similar', 'linked');
    }
    if (button.isConnected) button.disabled = false;
  });

  root.addEventListener('submit', (event) => {
    const form = (event.target as HTMLElement).closest<HTMLFormElement>('[data-cafeteria]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    void act(() => call('admin_save_cafeteria', {
      p_id: form.dataset.cafeteria ? Number(form.dataset.cafeteria) : null, p_strava_id: String(data.get('strava')), p_name: String(data.get('name')), p_active: data.has('active'),
    }), 'Jídelna je uložená.', 'cafeterias');
  });

  let timer = 0;
  root.querySelector('[data-linked-search]')!.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void refresh('linked'), 300);
  });
  await refresh(...Object.keys(sections));
}

if (!supabase) root.innerHTML = '<p>Správa funguje jen s připojenou databází.</p>';
else {
  try { await start(supabase); } catch (error) {
    console.error(error);
    root.innerHTML = '<p>Správu se nepodařilo načíst. Zkontroluj připojení a zkus to znovu.</p>';
  }
}
root.removeAttribute('aria-busy');
