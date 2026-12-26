import { handle, type StoredMessage } from './handler.ts'

declare const Deno: {
  env: { get: (name: string) => string | undefined }
  serve: (handler: (req: Request) => Promise<Response>) => void
}

// The server key is provided to the function by Supabase. It is never sent to the iPhone or kept in the repository.
const secret = (JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>).default
const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const headers: Record<string, string> = {
  'content-type': 'application/json',
  ...(secret ? { apikey: secret } : { apikey: legacy ?? '', authorization: `Bearer ${legacy}` }),
}

async function store(tokenHash: string, message: StoredMessage | null) {
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/ingest_sms`, {
    method: 'POST', headers, body: JSON.stringify({ p_token_hash: tokenHash, p_message: message }),
  })
  if (!r.ok) {
    // The status only: the error's own text could quote the message
    await r.body?.cancel()
    console.error(`ingest_sms failed: ${r.status}`)
    throw new Error('store failed')
  }
  return (await r.json()) as string
}

Deno.serve((req) => handle(req, { store, now: () => new Date() }))
