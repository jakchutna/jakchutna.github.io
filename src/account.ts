/** Registrace, přihlášení, obnova hesla a účet. Každá stránka má jeden formulář podle data-form. */
import { czechError } from './lib/errors.ts';
import { rememberUser } from './lib/session.ts';
import { supabase } from './lib/supabase.ts';

const main = document.querySelector<HTMLElement>('main')!;
const status = document.querySelector<HTMLElement>('[data-status]')!;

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
    location.assign(username ? '/' : '/ucet/');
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
    account.hidden = false;
  }
  if (problem) say(problem);
}

if (!supabase) finish('Účty zatím připravujeme', 'Jídelníček si můžeš prohlížet i bez přihlášení.');
else start(supabase).catch((error) => { console.error(error); say(czechError(error)); });
