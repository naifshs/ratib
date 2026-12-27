# Ratib · راتب

A bilingual (Arabic and English) budgeting app that follows the salary cycle instead of the calendar month.
It is an installable PWA: React, TypeScript and Tailwind on GitHub Pages, with Supabase as the backend.

    npm ci
    npm run dev                                          # needs VITE_SUPABASE_URL and VITE_SUPABASE_KEY in .env.local
    npm test                                             # cycle and money rules
    DATABASE_URL=postgres://… supabase/tests/run.sh      # schema and RLS, on an empty throwaway database

- `src/domain`: cycle and money rules, with no UI or network code
- `src/domain/salary.ts`: the salary as a basic amount with allowances and deductions. Each update starts in a chosen month, so earlier months keep theirs.
- `src/domain/scale.ts`: the published pay scale of military health specialists. A salary with a place on it goes up a step every year by itself.
- `src/store.ts`, `src/lib/device.ts`, `src/lib/outbox.ts`: a copy of the data on the device (IndexedDB), and the changes waiting to be sent.
  Supabase stays the source of truth: waiting changes are sent in order first, then its data replaces the copy.
- `supabase/migrations`: schema and Row Level Security, structure only
- `private/`: ignored by git. Real financial data stays there and must never be committed.

Only the Supabase URL and publishable key may appear in the frontend, never the secret or service_role key.
