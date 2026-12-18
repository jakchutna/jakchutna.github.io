import { createClient } from '@supabase/supabase-js';
import { supabaseConfig } from './config.ts';

/** Knihovnu načítají jen stránky s účtem; jídelníček si vystačí s obyčejným fetch. */
export const supabase = supabaseConfig && createClient(supabaseConfig.url, supabaseConfig.key);
