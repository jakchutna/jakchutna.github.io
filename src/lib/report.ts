/** Nahlášení recenze. Knihovna pro přihlášení se načte až po kliknutí. */
import { czechError } from './errors.ts';

const reasons = [['personal_attack', 'Útočí na někoho osobně'], ['vulgar', 'Je vulgární'], ['spam', 'Je to spam nebo reklama'], ['other', 'Něco jiného']] as const;

export function attachReports(root: HTMLElement): void {
  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-report]');
    if (button) void open(button);
  });
}

async function open(button: HTMLButtonElement): Promise<void> {
  button.disabled = true;
  try {
    const { supabase } = await import('./supabase.ts');
    const { data: { session } } = await supabase!.auth.getSession();
    if (!session) {
      location.assign(`/prihlaseni/?zpet=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    const dialog = document.createElement('dialog');
    dialog.className = 'dialog';
    dialog.setAttribute('aria-labelledby', 'report-title');
    dialog.innerHTML = `<h2 id="report-title">Proč recenzi nahlašuješ?</h2>
      <form>${reasons.map(([value, label]) => `<label class="option"><input type="radio" name="reason" value="${value}" required> ${label}</label>`).join('')}
        <label class="option-note">Chceš něco dodat? <textarea name="note" maxlength="300"></textarea></label>
        <p class="form-status" role="status"></p>
        <div class="notice__actions"><button class="button">Nahlásit</button><button class="button button--quiet" type="button" data-cancel>Zrušit</button></div></form>`;
    document.body.append(dialog);
    dialog.addEventListener('close', () => { dialog.remove(); if (!button.dataset.done) button.focus(); });
    dialog.querySelector('[data-cancel]')!.addEventListener('click', () => dialog.close());
    const form = dialog.querySelector('form')!;
    const submit = form.querySelector('button')!;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      const data = new FormData(form);
      const { error } = await supabase!.from('reports').insert({
        review_id: button.dataset.report!, reason: String(data.get('reason')), note: String(data.get('note')).trim() || null,
      });
      submit.disabled = false;
      if (error && error.code !== '23505') {
        form.querySelector('.form-status')!.textContent = error.code === '42501' ? 'Vlastní recenzi nahlásit nejde.' : czechError(error);
        return;
      }
      button.dataset.done = 'true';
      const done = document.createElement('p');
      done.className = 'hint';
      done.tabIndex = -1;
      done.textContent = error ? 'Tuhle recenzi už jsi nahlásil(a).' : 'Díky, správce se na ni podívá.';
      dialog.close();
      button.replaceWith(done);
      done.focus();
    });
    dialog.showModal();
  } catch (error) {
    console.error(error);
    button.textContent = 'Nepovedlo se, zkusit znovu';
  } finally {
    button.disabled = false;
  }
}
