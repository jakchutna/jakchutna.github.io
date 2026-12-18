/** Přezdívka pro hlavičku. Jen pro zobrazení, o právech rozhoduje databáze. */
const KEY = 'jakchutna.prihlasen';

export const ACCOUNT_LABEL = 'Můj účet';

export function rememberUser(username: string | null | undefined): void {
  try {
    if (username === undefined) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, username ?? ACCOUNT_LABEL);
  } catch { /* úložiště může být vypnuté */ }
  showUser();
}

export function showUser(): void {
  let name: string | null = null;
  try { name = localStorage.getItem(KEY); } catch { /* viz výše */ }
  const link = document.querySelector<HTMLAnchorElement>('.site-login');
  if (!link) return;
  link.textContent = name ?? 'Přihlásit se';
  link.href = name ? '/ucet/' : '/prihlaseni/';
  if (link.pathname === location.pathname) link.setAttribute('aria-current', 'page');
  else link.removeAttribute('aria-current');
}
