/**
 * Public values only: the project URL and its publishable (or anon) key.
 * Row Level Security protects the data. The secret / service_role key must never be put here.
 */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? 'https://utlbhvmnqfarvbwugxdr.supabase.co'
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_ojudKki51uFY6LUqqVfF0w_RIZ6bTmm'
export const INGEST_URL = `${SUPABASE_URL}/functions/v1/ingest-sms`
