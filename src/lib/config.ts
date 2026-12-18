const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Bez nastavení web běží na ukázkových datech a účty jsou vypnuté. */
export const supabaseConfig = url && key ? { url, key } : null;
