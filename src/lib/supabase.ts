import { createClient } from '@supabase/supabase-js'
import { SUPABASE_KEY, SUPABASE_URL } from '../config'

/** null until the project URL and publishable key are set in config.ts */
export const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY, {
  // A weak connection can leave a request open for minutes; changes wait on the device instead.
  global: { fetch: (url, init) => fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000) }) },
}) : null

/** Without internet an expired session cannot be renewed, and Supabase reports none although it is still stored. */
export const hasStoredSession = () =>
  SUPABASE_URL !== '' && localStorage.getItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`) !== null
