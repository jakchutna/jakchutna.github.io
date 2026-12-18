const messages: Record<string, string> = {
  invalid_credentials: 'E-mail nebo heslo nesedí.',
  email_not_confirmed: 'Nejdřív potvrď e-mail odkazem, který jsme ti poslali.',
  email_address_invalid: 'Tenhle e-mail nevypadá správně.',
  email_address_not_authorized: 'Na tuhle adresu teď nemůžeme poslat e-mail.',
  weak_password: 'Heslo je moc slabé. Zvol delší.',
  same_password: 'Nové heslo musí být jiné než to staré.',
  over_email_send_rate_limit: 'Poslali jsme moc e-mailů najednou. Zkus to za chvíli.',
  over_request_rate_limit: 'Moc pokusů najednou. Zkus to za pár minut.',
  // Třeba když poštovní server odmítne odeslat e-mail.
  unexpected_failure: 'Chyba je na naší straně, ne u tebe. Zkus to prosím později.',
  signup_disabled: 'Registrace jsou teď vypnuté.',
  otp_expired: 'Odkaz už neplatí. Nech si poslat nový.',
  session_not_found: 'Přihlášení vypršelo. Přihlas se znovu.',
  report_rate_limit: 'Za poslední hodinu jsi nahlásil(a) moc recenzí. Zkus to později.',
  review_rate_limit: 'Za poslední hodinu jsi přidal(a) moc hodnocení. Zkus to později.',
  username_too_soon: 'Přezdívku jde změnit jen jednou za den.',
  '23505': 'Tahle přezdívka už je obsazená.',
  '23514': 'Přezdívka má mít 3 až 20 znaků: písmena, číslice nebo podtržítko.',
};

/** Převede chybu ze Supabase na srozumitelnou češtinu. */
export function czechError(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return messages[code ?? ''] ?? messages[message ?? ''] ?? 'Něco se nepovedlo. Zkontroluj připojení a zkus to znovu.';
}
