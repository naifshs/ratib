import { cycleIndex, cycleRange } from '../domain/cycle'
import type {
  Budget, Commitment, DailyExpense, IngestToken, ListOption, MerchantRule, OptionKind, Payment, Settings, SmsMessage,
} from '../domain/types'
import { supabase } from './supabase'

type Row = Record<string, unknown>
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())
const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const mapKeys = (o: object, f: (k: string) => string) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]))
const fromRow = <T>(r: Row) => mapKeys(r, camel) as T
const toRow = (o: object): Row => mapKeys(o, snake)

const db = () => {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

/** The API returns at most 1000 rows at a time. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>) {
  const size = 1000
  const out: T[] = []
  for (let from = 0; ; from += size) {
    const rows = check(await page(from, from + size - 1)) ?? []
    out.push(...rows.map((r) => fromRow<T>(r)))
    if (rows.length < size) return out
  }
}

const SETTINGS = 'payday, net_salary, savings_target_pct, language, digits, auto_confirm'
const MESSAGE = 'id, received_at, sender, redacted_text, kind, amount, currency, merchant, occurred_on, status'
const COMMITMENT = 'id, name, category, provider, spend_type, frequency, amount, installments, first_due_date, auto_debit, account, pay_group, notes, archived_at, created_at'

export async function loadAll(today: string, defaults: Settings) {
  const row = check(await db().from('settings').select(SETTINGS).maybeSingle())
  const settings = row ? fromRow<Settings>(row) : defaults
  const cycle = cycleIndex(today, settings.payday)
  const since = cycleRange(cycle, settings.payday).start
  const messages = () => db().from('sms_messages').select(MESSAGE).order('received_at', { ascending: false }).order('id')
  const [commitments, payments, budgets, expenses, options, rules, pending, handled, token] = await Promise.all([
    all<Commitment>((a, b) => db().from('commitments').select(COMMITMENT).order('id').range(a, b)),
    all<Payment>((a, b) => db().from('payments').select('id, commitment_id, cycle_index, paid_at, actual_amount, sms_id')
      .order('id').range(a, b)),
    all<Budget>((a, b) => db().from('budgets').select('spend_type, monthly_amount').order('spend_type').range(a, b)),
    all<DailyExpense>((a, b) => db().from('daily_expenses').select('id, date, description, spend_type, amount, method, sms_id')
      .gte('date', since).order('id').range(a, b)),
    all<ListOption>((a, b) => db().from('list_options').select('kind, value, hidden').order('kind').order('value').range(a, b)),
    all<MerchantRule>((a, b) => db().from('merchant_rules').select('merchant_pattern, spend_type').order('merchant_pattern').range(a, b)),
    all<SmsMessage>((a, b) => messages().eq('status', 'pending').range(a, b)),
    messages().neq('status', 'pending').limit(60).then((r) => (check(r) ?? []).map((m) => fromRow<SmsMessage>(m))),
    db().from('ingest_tokens').select('id, created_at, last_used_at').is('revoked_at', null)
      .order('created_at', { ascending: false }).limit(1).maybeSingle().then((r) => { const t = check(r); return t && fromRow<IngestToken>(t) }),
  ])
  return { settings, commitments, payments, budgets, expenses, options, rules, messages: [...pending, ...handled], token }
}

export async function saveSettings(s: Settings, paydayChanged: boolean) {
  // Also moves recorded payments whose due date lands in another cycle.
  if (paydayChanged) check(await db().rpc('set_payday', { new_payday: s.payday }))
  check(await db().from('settings').upsert(toRow(s)))
}

export const saveCommitments = async (c: Commitment[]) => void check(await db().from('commitments').upsert(c.map(toRow)))
export const saveOptions = async (o: ListOption[]) => void check(await db().from('list_options').upsert(o))
export const renameOption = async (kind: OptionKind, from: string, to: string, hideOld: boolean) =>
  void check(await db().rpc('rename_option', { p_kind: kind, p_old: from, p_new: to, p_hide_old: hideOld }))
export const deleteCommitment = async (id: string) => void check(await db().from('commitments').delete().eq('id', id))
export const savePayments = async (p: Payment[]) =>
  void check(await db().from('payments').upsert(p.map(toRow), { onConflict: 'commitment_id,cycle_index' }))
export const deletePayments = async (ids: string[]) => void check(await db().from('payments').delete().in('id', ids))

export interface SmsEffects {
  expense?: DailyExpense
  payments?: Payment[]
  /** remembers this spend type for the merchant */
  rule?: MerchantRule
}
export const confirmSms = async (id: string, { expense, payments = [], rule }: SmsEffects) =>
  void check(await db().rpc('confirm_sms', {
    p_id: id, p_expense: expense ? toRow(expense) : null, p_payments: payments.map(toRow),
    p_merchant: rule?.merchantPattern ?? null, p_spend_type: rule?.spendType ?? null,
  }))
export const reopenSms = async (id: string) => void check(await db().rpc('reopen_sms', { p_id: id }))
export const ignoreSms = async (id: string) =>
  void check(await db().from('sms_messages').update({ status: 'ignored' }).eq('id', id).eq('status', 'pending'))

export const revokeTokens = async () =>
  void check(await db().from('ingest_tokens').update({ revoked_at: new Date().toISOString() }).is('revoked_at', null))
/** Only the hash is stored, so the token itself can be shown once and never again. */
export async function createToken(): Promise<string> {
  const base64 = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  const token = `ratib_${base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')}`
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
  await revokeTokens()
  check(await db().from('ingest_tokens').insert({ token_hash: [...hash].map((b) => b.toString(16).padStart(2, '0')).join('') }))
  return token
}
