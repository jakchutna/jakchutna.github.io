/** Datum ve tvaru RRRR-MM-DD podle pražského času, bez ohledu na zařízení. */
export function pragueToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function format(iso: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('cs-CZ', { timeZone: 'UTC', ...options }).format(new Date(`${iso}T12:00:00Z`));
}

export const longDate = (iso: string) => capitalize(format(iso, { weekday: 'long', day: 'numeric', month: 'long' }));
export const shortDate = (iso: string) => format(iso, { day: 'numeric', month: 'numeric' });
export const weekday = (iso: string) => capitalize(format(iso, { weekday: 'short' }));

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('cs') + text.slice(1);
}

export const shortDateTime = (timestamp: string) => new Intl.DateTimeFormat('cs-CZ', {
  timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', year: 'numeric',
}).format(new Date(timestamp));
