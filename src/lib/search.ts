/** Malá písmena bez diakritiky, jen písmena a číslice. Stejně to dělá private.fold() v databázi. */
export const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Slova k hledání. Díky fold() v nich nemůže být zástupný znak ani nic z dotazu. */
export const searchWords = (text: string): string[] => fold(text).split(' ').filter(Boolean).slice(0, 6);
