/** Potvrzení nevratné akce. Vrací true, jen když uživatel výslovně souhlasí. */
export function confirmAction(question: string, detail: string, action: string): Promise<boolean> {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog';
  const title = document.createElement('h2');
  title.textContent = question;
  title.id = 'dialog-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const text = document.createElement('p');
  text.textContent = detail;
  const form = document.createElement('form');
  form.method = 'dialog';
  form.className = 'notice__actions';
  form.innerHTML = '<button class="button button--quiet" value="no" autofocus>Nechat být</button><button class="button" value="yes"></button>';
  form.lastElementChild!.textContent = action;
  dialog.append(title, text, form);
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener('close', () => {
    dialog.remove();
    resolve(dialog.returnValue === 'yes');
  }));
}
