import { parse } from './parsers/index.ts'
import { fold, isCode, normalize, redact } from './text.ts'

/** The message as it is stored: masked and parsed. */
export interface StoredMessage {
  received_at: string
  sender: string
  redacted_text: string
  kind: string
  amount: number | null
  currency: string | null
  merchant: string | null
  occurred_on: string | null
  content_hash: string
}

export interface Deps {
  /** Checks the token and the rate limit, then stores the message. Without a message it only checks. */
  store: (tokenHash: string, message: StoredMessage | null) => Promise<string>
  now: () => Date
}

const MAX_BODY = 8000
const MAX_TEXT = 2000
const DAY = 86400000

/** Shown by the shortcut on the iPhone */
const REPLY: Record<string, [number, string]> = {
  saved: [200, 'وصلت الرسالة إلى راتب.'],
  duplicate: [200, 'وصلت هذه الرسالة قبل قليل، فلم تُكرَّر.'],
  code: [200, 'فيها رمز تحقق، فلم تُحفظ.'],
  connected: [200, 'الاتصال يعمل. لم يصل نص رسالة.'],
  bad_request: [400, 'صيغة الطلب غير صحيحة. راجع خطوات الدليل.'],
  bad_token: [401, 'الرمز السري غير صحيح أو أُوقف.'],
  bad_method: [405, 'اختر الطريقة POST.'],
  too_large: [413, 'الرسالة أطول من المسموح.'],
  rate_limited: [429, 'رسائل كثيرة خلال وقت قصير. حاول لاحقًا.'],
  error: [500, 'تعذر الحفظ. حاول مرة أخرى.'],
}
const reply = (status: string) => {
  const [code, message] = REPLY[status] ?? REPLY.error!
  return Response.json({ status, message }, { status: code, headers: { 'cache-control': 'no-store' } })
}

export const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, '0')).join('')

/** Reads at most MAX_BODY bytes, whatever the sender says the length is. */
async function readBody(req: Request): Promise<string | null> {
  const reader = req.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY) { await reader.cancel(); return null }
    chunks.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const c of chunks) { all.set(c, at); at += c.byteLength }
  return new TextDecoder().decode(all)
}

/** Message text must never be logged, here or in index.ts. */
export async function handle(req: Request, { store, now }: Deps): Promise<Response> {
  if (req.method !== 'POST') return reply('bad_method')
  const token = req.headers.get('x-ingest-token')?.trim() ?? ''
  if (!/^[\w-]{20,200}$/.test(token)) return reply('bad_token')
  const raw = await readBody(req)
  if (raw === null) return reply('too_large')

  let body: Record<string, unknown>
  try {
    const json: unknown = JSON.parse(raw)
    if (typeof json !== 'object' || json === null || Array.isArray(json)) return reply('bad_request')
    // The iPhone keyboard likes to write "Text" for "text"
    body = Object.fromEntries(Object.entries(json).map(([k, v]) => [k.trim().toLowerCase(), v]))
  } catch {
    return reply('bad_request')
  }
  const { text = '', sender = '', receivedat = '' } = body
  if (typeof text !== 'string' || typeof sender !== 'string' || typeof receivedat !== 'string') return reply('bad_request')
  if (text.length > MAX_TEXT || sender.length > 100) return reply('too_large')

  const tokenHash = await sha256(token)
  try {
    const clean = normalize(text)
    // Neither of these stores anything; the token is still checked and the visit recorded.
    if (!clean || isCode(clean)) {
      const result = await store(tokenHash, null)
      return reply(result === 'ok' ? (clean ? 'code' : 'connected') : result)
    }
    const at = now()
    const sent = new Date(receivedat)
    const age = at.getTime() - sent.getTime()
    const receivedAt = age > -5 * 60000 && age < 7 * DAY ? sent : at
    const safe = redact(clean)
    const from = redact(normalize(sender))
    const parsed = parse(safe, from, receivedAt)
    return reply(await store(tokenHash, {
      received_at: receivedAt.toISOString(), sender: from || (parsed.sender ?? ''), redacted_text: safe,
      kind: parsed.kind, amount: parsed.amount, currency: parsed.currency, merchant: parsed.merchant,
      occurred_on: parsed.occurredOn, content_hash: await sha256(fold(safe)),
    }))
  } catch {
    return reply('error')
  }
}
