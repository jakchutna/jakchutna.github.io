/** Registrace, přihlášení, obnova hesla a účet. Každá stránka má jeden formulář podle data-form. */
import { czechError } from './lib/errors.ts';
import { capitalize, shortDateTime } from './lib/dates.ts';
import { confirmAction } from './lib/dialog.ts';
import { esc } from './lib/html.ts';
import { stars } from './lib/rating.ts';
import { safeReturn } from './lib/reviews.ts';
import { rememberUser } from './lib/session.ts';
import { supabase } from './lib/supabase.ts';

const main = document.querySelector<HTMLElement>('main')!;
let status = document.querySelector<HTMLElement>('[data-status]')!;

function say(text: string, kind: 'ok' | 'error' = 'error'): void {
  status.textContent = text;
  status.dataset.status = kind;
}

/** Nahradí formulář závěrečnou zprávou a přesune na ni pozornost. */
function finish(title: string, text: string): void {
  const heading = document.createElement('h1');
  heading.textContent = title;
  heading.tabIndex = -1;
  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  const box = document.createElement('div');
  box.className = 'account';
  box.append(heading, paragraph);
  main.replaceChildren(box);
  heading.focus();
}

function onSubmit(name: string, action: (data: Record<string, string>) => Promise<void>): void {
  const form = document.querySelector<HTMLFormElement>(`[data-form="${name}"]`);
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button')!;
    status = form.querySelector<HTMLElement>('[data-status]')!;
    button.disabled = true;
    say('', 'ok');
    try {
      await action(Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)])));
    } catch (error) {
      say(czechError(error));
    } finally {
      button.disabled = false;
    }
  });
}

/** Odkaz z e-mailu může skončit chybou, kterou Supabase předá v adrese. */
function linkError(): string | null {
  const params = new URLSearchParams(location.hash.slice(1));
  return params.get('error') ? czechError({ code: params.get('error_code') ?? '' }) : null;
}

interface MyReview { id: string; stars: number; body: string | null; created_at: string; hidden_at: string | null; meals: { date: string; number: number; name: string; active: boolean } }

async function showMyReviews(client: NonNullable<typeof supabase>, userId: string, box: HTMLElement): Promise<void> {
  const { data, error } = await client.from('reviews')
    .select('id,stars,body,created_at,hidden_at,meals(date,number,name,active)')
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(200).overrideTypes<MyReview[], { merge: false }>();
  if (error) { box.innerHTML = '<p>Hodnocení se nepodařilo načíst.</p>'; return; }
  if (!data.length) { box.innerHTML = '<p>Zatím jsi nic neohodnotil(a). <a href="/">Podívej se na dnešní oběd</a>.</p>'; return; }
  box.innerHTML = `<ul>${data.map((r) => `<li>
    <p><b>${esc(capitalize(r.meals.name))}</b></p>
    <p>${stars(r.stars)}<span class="sr">${r.stars} z 5 hvězd</span> <span class="hint">oběd ${shortDateTime(`${r.meals.date}T12:00:00Z`)}</span></p>
    ${r.body ? `<p class="reviews__text">${esc(r.body)}</p>` : ''}
    ${r.hidden_at ? '<p class="hint">Recenzi skryl správce, ostatní ji nevidí.</p>' : ''}
    <p class="my-reviews__actions">
      ${r.meals.active && !r.hidden_at ? `<a href="/hodnoceni/?datum=${r.meals.date}&amp;obed=${r.meals.number}">Upravit</a>` : ''}
      ${r.hidden_at ? '' : `<button class="link" type="button" data-delete="${esc(r.id)}" aria-label="Smazat hodnocení: ${esc(r.meals.name)}">Smazat</button>`}
    </p>
  </li>`).join('')}</ul>`;
  box.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach((button) => button.addEventListener('click', async () => {
    if (!await confirmAction('Smazat hodnocení?', 'Hvězdičky i text zmizí.', 'Smazat')) return;
    button.disabled = true;
    const { error: failed } = await client.from('reviews').delete().eq('id', button.dataset.delete!);
    if (failed) { button.disabled = false; button.textContent = 'Nepovedlo se, zkusit znovu'; return; }
    await showMyReviews(client, userId, box);
  }));
}

async function start(client: NonNullable<typeof supabase>): Promise<void> {
  const problem = linkError();
  const { data: { session } } = await client.auth.getSession();

  const loadUsername = async (id: string): Promise<string | null> => {
    const { data, error } = await client.from('profiles').select('username').eq('id', id).single();
    if (error) throw error;
    return data.username as string | null;
  };

  onSubmit('login', async ({ email, password }) => {
    const { data, error } = await client.auth.signInWithPassword({ email: email!.trim(), password: password! });
    if (error) throw error;
    const username = await loadUsername(data.user.id);
    rememberUser(username);
    location.assign(username ? safeReturn(location.search, location.origin) ?? '/' : '/ucet/');
  });

  onSubmit('register', async ({ username, email, password }) => {
    const { data: free, error: checkError } = await client.rpc('username_available', { name: username!.trim() });
    if (checkError) throw checkError;
    if (!free) return say('Tahle přezdívka je obsazená nebo vyhrazená. Zkus jinou.');
    const { error } = await client.auth.signUp({
      email: email!.trim(), password: password!,
      options: { data: { username: username!.trim() }, emailRedirectTo: `${location.origin}/ucet/` },
    });
    if (error) throw error;
    finish('Podívej se do e-mailu', `Na ${email!.trim()} jsme poslali odkaz. Kliknutím na něj účet potvrdíš. Když nic nepřijde, zkontroluj spam.`);
  });

  onSubmit('forgot', async ({ email }) => {
    const { error } = await client.auth.resetPasswordForEmail(email!.trim(), { redirectTo: `${location.origin}/nove-heslo/` });
    if (error) throw error;
    finish('Podívej se do e-mailu', 'Pokud u nás tahle adresa má účet, poslali jsme na ni odkaz pro nové heslo.');
  });

  onSubmit('new-password', async ({ password }) => {
    const { data, error } = await client.auth.updateUser({ password: password! });
    if (error) throw error;
    rememberUser(await loadUsername(data.user.id));
    finish('Heslo je změněné', 'Jsi přihlášený(á) a příště použij nové heslo.');
  });

  if (document.querySelector('[data-form="new-password"]') && !session) {
    finish('Odkaz už neplatí', 'Nech si na stránce přihlášení poslat nový odkaz pro změnu hesla.');
    return;
  }

  const account = document.querySelector<HTMLElement>('[data-account]');
  if (account) {
    if (!session) {
      rememberUser(undefined);
      if (problem) return finish('Potvrzení se nepovedlo', problem);
      location.replace('/prihlaseni/');
      return;
    }
    const username = await loadUsername(session.user.id);
    rememberUser(username);
    const show = (name: string | null) => {
      account.querySelector('h1')!.textContent = name ?? 'Zvol si přezdívku';
      account.querySelector<HTMLInputElement>('[name="username"]')!.value = name ?? '';
    };
    show(username);
    account.querySelector('[data-email]')!.textContent = session.user.email ?? '';
    onSubmit('username', async ({ username: wanted }) => {
      const { data, error } = await client.from('profiles').update({ username: wanted!.trim() }).eq('id', session.user.id).select('username').single();
      if (error) throw error;
      show(data.username as string);
      rememberUser(data.username as string);
      say('Přezdívka je uložená.', 'ok');
    });
    account.querySelector('[data-logout]')!.addEventListener('click', async () => {
      await client.auth.signOut({ scope: 'local' });
      rememberUser(undefined);
      location.assign('/');
    });
    onSubmit('delete-account', async ({ password }) => {
      // Ověření heslem chrání účet na cizím nebo odemčeném zařízení.
      const { error: wrong } = await client.auth.signInWithPassword({ email: session.user.email!, password: password! });
      if (wrong) return say(wrong.code === 'invalid_credentials' ? 'Heslo nesedí.' : czechError(wrong));
      if (!await confirmAction('Opravdu smazat účet?', 'Zmizí i všechna tvoje hodnocení.', 'Smazat účet')) return;
      const { error } = await client.rpc('delete_my_account');
      if (error) throw error;
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
      rememberUser(undefined);
      finish('Účet je smazaný', 'Smazali jsme i všechna tvoje hodnocení.');
    });
    account.hidden = false;
    const { data: role } = await client.from('user_roles').select('role').eq('user_id', session.user.id).maybeSingle();
    account.querySelector<HTMLElement>('[data-admin]')!.hidden = role?.role !== 'admin';
    await showMyReviews(client, session.user.id, account.querySelector('[data-my-reviews]')!);
  }
  if (problem) say(problem);
}

if (!supabase) finish('Účty zatím připravujeme', 'Jídelníček si můžeš prohlížet i bez přihlášení.');
else start(supabase).catch((error) => { console.error(error); say(czechError(error)); });
